"""Patient-isolated prescription RAG over Supabase pgvector."""
import asyncio
import logging
import os
from datetime import datetime, timezone

from core.cruds.base import oid
from core.database.database import get_database
from rag.embeddings.embedding_service import embed, embed_text

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200
RETRIEVAL_COUNT = 5
MEDICINE_INFO_TERMS = {"use", "used", "uses", "purpose", "work", "works", "benefit", "benefits", "side", "effect", "effects", "precaution", "precautions", "warning", "warnings"}
CHANGE_TERMS = {"change", "increase", "decrease", "stop", "replace", "double"}


def _tokens(text: str) -> set[str]:
    return embed(text)


def _split_text(text: str) -> list[str]:
    """Recursive-style character chunks with overlap, adapted from the reference RAG."""
    text = " ".join(str(text or "").split())
    if not text:
        return []
    chunks, start = [], 0
    while start < len(text):
        end = min(len(text), start + CHUNK_SIZE)
        if end < len(text):
            candidates = [text.rfind(separator, start, end) for separator in (". ", "; ", ", ", " ")]
            boundary = max(candidates)
            if boundary > start + CHUNK_SIZE // 2:
                end = boundary + 1
        chunks.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(end - CHUNK_OVERLAP, start + 1)
    return chunks


def build_prescription_chunks(prescription: dict) -> list[dict]:
    """Create precise, attributable chunks rather than flattening the whole record."""
    sections = []
    if prescription.get("diagnosis"):
        sections.append(("diagnosis", None, f"Recorded diagnosis: {prescription['diagnosis']}."))
    for medicine in prescription.get("medicines", []):
        if isinstance(medicine, dict):
            name = str(medicine.get("name") or "Medicine").strip()
            facts = [f"Prescribed medicine: {name}."]
            for label, key in (("Dosage", "dosage"), ("Frequency", "frequency"), ("Duration", "duration")):
                if medicine.get(key):
                    facts.append(f"{label}: {medicine[key]}.")
            sections.append(("medicine", name, " ".join(facts)))
        elif medicine:
            name = str(medicine).strip(); sections.append(("medicine", name, f"Prescribed medicine: {name}."))
    for chunk_type, label, value in (
        ("instructions", "Doctor's recorded instructions", prescription.get("instructions")),
        ("follow_up", "Recorded follow-up", prescription.get("follow_up")),
        ("doctor_notes", "Doctor's recorded notes", prescription.get("doctor_notes")),
    ):
        if value:
            sections.append((chunk_type, None, f"{label}: {value}."))
    return [{"chunk_type": chunk_type, "medicine_name": medicine_name, "text": piece} for chunk_type, medicine_name, text in sections for piece in _split_text(text)]


def _vector_literal(values: list[float]) -> str:
    return "[" + ",".join(f"{value:.8g}" for value in values) + "]"


async def ingest_prescription(prescription: dict) -> int:
    db = get_database(); prescription_id = str(prescription["_id"])
    await db.rag_chunks.delete_many({"prescription_id": prescription_id})
    chunks = build_prescription_chunks(prescription)
    if not chunks:
        return 0
    embeddings = await asyncio.gather(*[embed_text(chunk["text"], "RETRIEVAL_DOCUMENT", f"CityCare prescription {chunk['chunk_type']}") for chunk in chunks])
    model = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    entries = [{"patient_id": prescription["patient_id"], "prescription_id": prescription_id, "doctor_id": prescription["doctor_id"], "hospital_id": prescription["hospital_id"], "appointment_id": prescription["appointment_id"], "source": "prescription", "chunk_type": chunk["chunk_type"], "medicine_name": chunk["medicine_name"], "text": chunk["text"], "tokens": sorted(_tokens(chunk["text"])), "embedding_model": model if embedding else "lexical-fallback", "created_at": datetime.now(timezone.utc)} for chunk, embedding in zip(chunks, embeddings)]
    result = await db.rag_chunks.insert_many(entries)
    async with db.pool.acquire() as connection:
        for chunk_id, embedding in zip(result.inserted_id, embeddings):
            if embedding:
                await connection.execute("UPDATE prescription_context_chunks SET embedding=$2::extensions.vector WHERE id=$1::uuid", chunk_id, _vector_literal(embedding))
    return len(entries)


async def _ensure_chunks(patient_id: str, prescription_id: str | None) -> None:
    db = get_database(); query = {"patient_id": patient_id}
    if prescription_id:
        query["_id"] = oid(prescription_id)
    target_model = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    for prescription in await db.prescriptions.find(query).to_list(20):
        chunks = await db.rag_chunks.find({"prescription_id": prescription["_id"]}).to_list(None)
        indexed = chunks and any(chunk.get("embedding_model") == target_model for chunk in chunks)
        if not indexed:
            try:
                await ingest_prescription(prescription)
            except Exception:
                logging.exception("Unable to index prescription %s", prescription["_id"])


async def _lexical_retrieve(patient_id: str, question: str, prescription_id: str | None) -> list[dict]:
    query = {"patient_id": patient_id}
    if prescription_id:
        query["prescription_id"] = prescription_id
    wanted = _tokens(question); chunks = [chunk async for chunk in get_database().rag_chunks.find(query)]
    chunks.sort(key=lambda chunk: len(wanted.intersection(set(chunk.get("tokens", [])))), reverse=True)
    for chunk in chunks:
        chunk["similarity"] = None
    return chunks[:RETRIEVAL_COUNT]


async def retrieve(patient_id: str, question: str, prescription_id: str | None = None) -> list[dict]:
    await _ensure_chunks(patient_id, prescription_id)
    query_embedding = await embed_text(question, "RETRIEVAL_QUERY")
    if not query_embedding:
        return await _lexical_retrieve(patient_id, question, prescription_id)
    db = get_database(); parameters = [_vector_literal(query_embedding), oid(patient_id)]; prescription_filter = ""
    if prescription_id:
        parameters.append(oid(prescription_id)); prescription_filter = " AND prescription_id=$3::uuid"
    sql = f"""SELECT id,prescription_id,source,chunk_type,medicine_name,text,embedding_model,1-(embedding <=> $1::extensions.vector) AS similarity FROM prescription_context_chunks WHERE patient_id=$2::uuid AND embedding IS NOT NULL{prescription_filter} ORDER BY embedding <=> $1::extensions.vector LIMIT {RETRIEVAL_COUNT}"""
    try:
        async with db.pool.acquire() as connection:
            rows = await connection.fetch(sql, *parameters)
        if rows:
            return [{**dict(row), "id": str(row["id"]), "prescription_id": str(row["prescription_id"])} for row in rows]
    except Exception:
        logging.exception("Vector retrieval failed; using lexical fallback")
    return await _lexical_retrieve(patient_id, question, prescription_id)


async def is_prescription_related(patient_id: str, question: str, prescription_id: str | None = None) -> bool:
    if prescription_id:
        return True
    normalized = " ".join(question.lower().split()); query_tokens = _tokens(question)
    docs = await get_database().prescriptions.find({"patient_id": patient_id}).sort("created_at", -1).to_list(10)
    for doc in docs:
        for medicine in doc.get("medicines", []):
            name = medicine.get("name", "") if isinstance(medicine, dict) else str(medicine)
            meaningful = _tokens(name) - {"tablet", "tablets", "capsule", "gel", "cream", "syrup", "injection"}
            if name.lower() in normalized or meaningful.intersection(query_tokens):
                return True
    return False


def _sources(chunks: list[dict]) -> list[dict]:
    return [{"prescription_id": str(chunk["prescription_id"]), "section": chunk.get("chunk_type") or "prescription", "medicine": chunk.get("medicine_name"), "score": round(float(chunk["similarity"]), 4) if chunk.get("similarity") is not None else None, "excerpt": chunk["text"][:300]} for chunk in chunks]


async def answer(patient_id: str, question: str, prescription_id: str | None = None) -> tuple[str, list[dict]]:
    from core.services import patient_context
    from services.general_health_service import prescription_information_answer
    normalized = " ".join(question.lower().split()); words = _tokens(question)
    if words.intersection(CHANGE_TERMS) or "can i take" in normalized:
        return await patient_context(patient_id, question, prescription_id), []
    chunks = await retrieve(patient_id, question, prescription_id)
    if not chunks:
        return await patient_context(patient_id, question, prescription_id), []
    if any(chunk.get("chunk_type") == "medicine" for chunk in chunks) and words.intersection(MEDICINE_INFO_TERMS):
        generated = await prescription_information_answer(question, "\n\n---\n\n".join(chunk["text"] for chunk in chunks))
        if generated:
            return generated, _sources(chunks)
    return await patient_context(patient_id, question, prescription_id), _sources(chunks)

"""Gemini semantic embeddings with a deterministic lexical fallback."""
import asyncio
import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

EMBEDDING_DIMENSIONS = 768


def embed(text: str) -> set[str]:
    """Lexical features retained as an offline fallback."""
    return {token.lower() for token in re.findall(r"[a-zA-Z0-9]+", text) if len(token) > 2}


def _request_embedding(text: str, task_type: str, title: str | None) -> list[float] | None:
    api_key = os.getenv("GOOGLE_API_KEY", "").strip()
    if not api_key:
        return None
    model = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001").strip()
    endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + f"{quote(model, safe='-_.')}:embedContent"
    config = {"taskType": task_type, "outputDimensionality": EMBEDDING_DIMENSIONS}
    if title and task_type == "RETRIEVAL_DOCUMENT":
        config["title"] = title
    # The v1beta REST endpoint currently applies these fields at the request root.
    body = {"model": f"models/{model}", "content": {"parts": [{"text": text}]}, **config}
    request = Request(endpoint, data=json.dumps(body).encode("utf-8"), headers={"Content-Type": "application/json", "x-goog-api-key": api_key}, method="POST")
    try:
        with urlopen(request, timeout=30) as response:
            values = json.loads(response.read()).get("embedding", {}).get("values", [])
        return [float(value) for value in values] if len(values) == EMBEDDING_DIMENSIONS else None
    except (HTTPError, URLError, TimeoutError, ValueError, json.JSONDecodeError):
        return None


async def embed_text(text: str, task_type: str = "RETRIEVAL_DOCUMENT", title: str | None = None) -> list[float] | None:
    return await asyncio.to_thread(_request_embedding, text, task_type, title)

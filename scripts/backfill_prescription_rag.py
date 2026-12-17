"""Create or refresh semantic RAG chunks for all existing prescriptions."""
import asyncio
import os
import sys

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from core.database.database import create_indexes, get_database
from services.rag_service import ingest_prescription


async def main():
    await create_indexes()
    db = get_database(); prescriptions = await db.prescriptions.find().to_list(None)
    chunks = 0
    for prescription in prescriptions:
        chunks += await ingest_prescription(prescription)
    print(f"Indexed {chunks} chunks from {len(prescriptions)} prescriptions.")
    await db.pool.close(); db.pool = None


if __name__ == "__main__":
    asyncio.run(main())

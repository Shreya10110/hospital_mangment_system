"""Create or refresh the administrator configured in .env or the environment."""

import asyncio

from dotenv import load_dotenv

load_dotenv()

from core.database.database import create_indexes
from services.admin_bootstrap import ensure_admin


async def main():
    await create_indexes()
    await ensure_admin(required=True)
    print("Configured admin account is ready")


if __name__ == "__main__":
    asyncio.run(main())

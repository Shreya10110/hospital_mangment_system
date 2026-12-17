"""Create or refresh the configured administrator after PostgreSQL initializes."""

import logging
import os
from datetime import datetime, timezone

from pydantic import EmailStr, TypeAdapter, ValidationError

from commons.auth import hash_password, verify_password
from core.database.database import DuplicateKeyError, get_database


async def ensure_admin(*, required: bool = False) -> bool:
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not email or not password:
        if required:
            raise RuntimeError("Set both ADMIN_EMAIL and ADMIN_PASSWORD before seeding the admin")
        logging.warning("Admin bootstrap skipped: ADMIN_EMAIL and ADMIN_PASSWORD must both be set")
        return False

    try:
        email = str(TypeAdapter(EmailStr).validate_python(email))
    except ValidationError as exc:
        raise RuntimeError("ADMIN_EMAIL must be a valid sign-in email address") from exc
    if len(password) < 8 or len(password.encode("utf-8")) > 72:
        raise RuntimeError("ADMIN_PASSWORD must be 8 to 72 bytes long")

    users = get_database().users
    existing = await users.find_one({"email": email})
    if existing and existing.get("role") != "admin":
        raise RuntimeError("ADMIN_EMAIL already belongs to a non-admin account")
    if existing and verify_password(password, existing.get("password", "")):
        return True

    now = datetime.now(timezone.utc)
    if existing:
        await users.update_one(
            {"_id": existing["_id"]},
            {"$set": {"password": hash_password(password), "updated_at": now}},
        )
    else:
        try:
            await users.insert_one({
                "first_name": "CityCare",
                "last_name": "Admin",
                "email": email,
                "mobile": "9999999999",
                "password": hash_password(password),
                "role": "admin",
                "created_at": now,
                "updated_at": now,
            })
        except DuplicateKeyError:
            # Another server instance may have inserted it during startup.
            concurrent = await users.find_one({"email": email})
            if not concurrent or concurrent.get("role") != "admin":
                raise
    logging.info("Configured administrator account is ready")
    return True

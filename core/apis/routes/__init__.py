"""HTTP router package.

The feature routers live here.  `router` remains the aggregate imported by the
application so the original API URLs stay stable while endpoints are migrated
feature-by-feature from the compatibility module.
"""
from fastapi import APIRouter

from core.apis.legacy_routes import router as legacy_router
from voice_agent import router as voice_booking_router

router = APIRouter()
router.include_router(legacy_router)
router.include_router(voice_booking_router)

__all__ = ["router"]

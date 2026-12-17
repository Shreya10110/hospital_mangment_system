"""FastAPI router for the voice-guided appointment booking agent."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from commons.auth import require
from .gemini_interpreter import interpret_booking_answer
from .voice_agent_schemas import VoiceBookingInterpret

router = APIRouter(tags=["Voice booking"])

IST = timezone(timedelta(hours=5, minutes=30))


@router.post("/voice-booking/interpret")
async def voice_booking_interpret(
    payload: VoiceBookingInterpret,
    user=Depends(require("patient")),
):
    """Interpret one unclear voice-booking answer for the active step."""
    if payload.step in {"hospital", "doctor", "slot"} and not payload.options:
        raise HTTPException(422, "Available options are required for this step")
    today = datetime.now(IST).date().isoformat()
    return await interpret_booking_answer(payload, today)


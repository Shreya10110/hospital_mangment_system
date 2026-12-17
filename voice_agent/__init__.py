"""Dedicated voice-booking agent package for CityCare.

Everything related to the backend voice-booking agent lives here:
- `voice_agent_schemas.py`: Request/option validation schemas.
- `gemini_interpreter.py`: Bounded Gemini interpreter for unclear steps 1-4.
- `voice_agent_router.py`: FastAPI router exposing `POST /voice-booking/interpret`.
"""

from .gemini_interpreter import interpret_booking_answer
from .voice_agent_router import router
from .voice_agent_schemas import VoiceBookingInterpret, VoiceBookingOption

__all__ = [
    "VoiceBookingInterpret",
    "VoiceBookingOption",
    "interpret_booking_answer",
    "router",
]


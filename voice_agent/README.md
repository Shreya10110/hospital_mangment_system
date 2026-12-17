# Voice Booking Agent (Backend)

Self-contained backend module for CityCare's voice-guided appointment booking assistant (`/voice-booking`).

## Files

- `voice_agent_router.py` — FastAPI route `POST /voice-booking/interpret` (patient-authenticated).
- `voice_agent_schemas.py` — Pydantic request schemas (`VoiceBookingInterpret`, `VoiceBookingOption`).
- `gemini_interpreter.py` — Calls Gemini `generateContent` only when frontend local parsing cannot resolve steps 1–4 (`hospital`, `doctor`, `date`, `slot`), and validates the returned JSON against allowed options.
- `__init__.py` — Package exports (`router`, schemas, interpreter).

The corresponding frontend UI lives in `frontend/src/voice_agent/`, and the full flow is documented in `docs/VOICE_BOOKING_FLOW.md`.


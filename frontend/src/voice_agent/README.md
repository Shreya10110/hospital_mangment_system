# Voice Booking Agent (Frontend)

Self-contained frontend module for CityCare's `/voice-booking` guided appointment booking assistant.

## Files

- `VoiceBookingAgentPage.jsx` — Main UI, browser Web Speech recognition/synthesis, and 9-step booking state machine.
- `booking_steps.js` — Ordered step titles, spoken questions, and validation rules.
- `speech_parsers.js` — Local parsers for spoken dates, time slots, number words, and hospital/doctor labels.
- `ai_fallback_client.js` — Calls `POST /voice-booking/interpret` only when local parsing cannot resolve steps 1–4 (`hospital`, `doctor`, `date`, `slot`).
- `voice_agent.css` — Page and button styles.

## Model boundary

The frontend owns the step sequence and validation. Gemini is never called for age, reason, temperature, symptoms, or confirmation, and never creates appointments directly.


# CityCare voice appointment booking

The patient must be signed in. The voice page is at `/voice-booking`. A patient can speak, type, or tap an option. Speech recognition and spoken replies use browser APIs. The frontend controls the numbered sequence. When a local parser cannot understand a hospital, doctor, date, or time, the authenticated `POST /voice-booking/interpret` endpoint asks Gemini to interpret **only that current field**. The app validates the answer before advancing.

## Step-by-step flow

1. **Choose hospital.** Load verified hospitals from `GET /hospitals`. Accept one result from that list. If a city matches more than one, ask the patient to choose a specific hospital.
2. **Choose doctor.** Load doctors from `GET /hospitals/{hospital_id}/doctors`. Accept one doctor attached to the selected hospital.
3. **Choose date.** Accept today, tomorrow, or a valid date within the next seven days. Reject dates outside the server's booking window.
4. **Choose time.** Request `GET /hospitals/{hospital_id}/doctors/{doctor_id}/slots?date=...`. Show live available slots. Refresh availability before accepting the patient's choice.
5. **Ask patient age.** Require a whole number from 0 through 120.
6. **Ask reason for visit.** Require 10 through 1000 characters, like the regular booking form.
7. **Ask temperature.** This is optional. Accept Celsius or Fahrenheit, convert Celsius to Fahrenheit, and validate against the API's 95–110 °F range. The patient may skip.
8. **Ask symptoms.** This is optional. Capture up to 12 symptoms. The patient may say “none.”
9. **Review and confirm.** Read back hospital, doctor, date, time, age, reason, temperature, and symptoms. Submit only after an explicit “yes.” “No” or “cancel” creates no appointment.
10. **Save and report.** Send `POST /appointments` with the same fields as the form. A successful response is a booking request. If the API returns `409`, reload the live slots and ask for another time or date. Never claim a booking succeeded until the API confirms it.

## Slot race example

If patients A and B both see 10:30, the UI might let both select it. The database's active-slot uniqueness constraint allows only one successful `POST /appointments`. The other receives `409`; the voice flow refreshes available slots. The server and database are the final authority, not the voice transcript or model.

## Folder structure

```text
voice_agent/
  voice_agent_router.py        FastAPI endpoint: POST /voice-booking/interpret
  voice_agent_schemas.py       Pydantic schemas for step, utterance, and options
  gemini_interpreter.py        Gemini request and bounded response validation
  README.md                    Backend module overview
frontend/src/voice_agent/
  VoiceBookingAgentPage.jsx    Guided dialogue, API calls, and speech controls
  booking_steps.js             Ordered step titles, questions, and validation contract
  speech_parsers.js            Date, time, age, and option parsing helpers
  ai_fallback_client.js        Calls the authenticated interpretation endpoint
  voice_agent.css              Styles for the voice page and entry links
  README.md                    Model behavior and response contract
docs/
  VOICE_BOOKING_FLOW.md        Product and technical flow
```

## Model boundary

Gemini only assists with steps 1–4 when local parsing fails. It receives the current step, short utterance, and allowed public hospital/doctor/slot options. Age, reason, temperature, symptoms, and confirmation stay in the local guided flow. The model cannot submit an appointment. When the model is unavailable, the patient can use the on-screen choices or type a clearer answer. The slot is checked again by `POST /appointments` and its database uniqueness constraint.

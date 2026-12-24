# CityCare — Hospital Management and Patient Assistant

CityCare is a full stack healthcare coordination project connecting patients, doctors, hospitals, and administrators. It brings appointment requests, verified doctor affiliations, prescriptions, and patient access to care records into one application. Patients can book through a form or a guided voice interface and ask questions about their own prescriptions.

The project focuses on three engineering challenges: enforcing an approval workflow across roles, preventing two patients from booking the same slot, and retrieving prescription information without mixing records between patients.

## What it does

| Role | Capabilities |
| --- | --- |
| **Patient** | Find verified hospitals and approved doctors; book, view, and cancel appointments; download prescriptions; ask the patient assistant; book through the voice receptionist. |
| **Doctor** | Request affiliation with a verified hospital; review appointment requests; accept or reject visits; create prescriptions for eligible appointments; view their schedule and patients. |
| **Hospital** | Manage its profile, review doctor affiliation requests, view its approved doctors, and track its appointments. |
| **Admin** | Review hospital and doctor registrations and inspect verified providers and their affiliation status. |

### End-to-end care flow

1. A hospital registers, and an administrator verifies it.
2. A doctor registers, is verified by an administrator, and requests to join a hospital.
3. That hospital approves the affiliation. The doctor then appears in that hospital’s doctor list.
4. A patient selects the hospital, doctor, date, and available time, then submits an appointment request with age and visit details.
5. The doctor accepts or rejects the request. After an eligible consultation, the doctor can create a prescription.
6. The patient can view or download the prescription and ask questions about its recorded medicines and instructions.

## Engineering highlights

- **Booking concurrency:** available slots are displayed before submission, while a PostgreSQL partial unique index on active appointments enforces one booking per hospital, doctor, date, and time. A conflicting request receives HTTP `409`, so the UI can refresh the choices.
- **Role and affiliation checks:** JWT authentication and API role guards control access. Patient-facing doctor lists require both administrator verification and approval by the selected hospital. Hospital queries are scoped to that hospital’s account.
- **Prescription retrieval:** prescriptions are split into labeled chunks, embedded with Gemini, and stored in Supabase PostgreSQL with pgvector. Retrieval filters by the patient ID derived from the JWT, optionally narrows to one prescription, and returns source excerpts. A lexical fallback is available when vector retrieval is unavailable.
- **Guided voice booking:** the browser’s speech recognition and speech synthesis APIs power a numbered booking dialogue. Local parsers handle clear answers; Gemini interprets unclear hospital, doctor, date, or time answers against the allowed options. The application validates the result and submits only after explicit confirmation. The model never books an appointment.
- **Medicine information:** the patient assistant uses retrieved prescription context for recorded facts and can provide general educational information about a named medicine. It does not choose treatments or change prescribed doses.
- **Record access:** prescription details remain available in the patient portal, and PDFs are generated from the saved record when requested.

## Architecture

```mermaid
flowchart LR
    Browser[React + Vite portals] -->|JWT + JSON| API[FastAPI]
    Voice[Browser speech APIs] --> Browser
    API --> Auth[Role and affiliation checks]
    Auth --> DB[(Supabase PostgreSQL)]
    DB --> Vectors[(pgvector prescription chunks)]
    API --> RAG[Prescription retrieval service]
    RAG --> Vectors
    RAG --> Gemini[Gemini API]
    API --> PDF[ReportLab PDF generation]
    Browser -->|Unclear booking answer| Interpreter[Voice interpretation endpoint]
    Interpreter --> Gemini
```

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, Lucide icons, browser Web Speech APIs |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Data | Supabase PostgreSQL, `asyncpg`, pgvector |
| Authentication | JWT, bcrypt password hashes, role-based route guards |
| AI and retrieval | Gemini text and embedding APIs, patient-scoped vector search, lexical fallback |
| Documents | ReportLab for prescription PDFs |
| Deployment configuration | Render blueprint for API and frontend; Vercel rewrite configuration for the frontend |

### Main code areas

```text
frontend/src/              React portals, API client, and patient assistant
frontend/src/voice_agent/  Voice booking UI, ordered steps, and speech parsing
voice_agent/               Authenticated Gemini interpretation endpoint
core/apis/                 FastAPI routes and request schemas
core/database/             PostgreSQL schema, indexes, and data access
services/                  Prescription RAG, PDF generation, and admin bootstrap
rag/                       Embedding and vector search helpers
docs/                      Detailed voice booking flow
scripts/                   Admin setup and regression utilities
```

## Run locally

You need Python, Node.js/npm, and a Supabase PostgreSQL project with pgvector available. Use the **session pooler** connection string from Supabase, especially on an IPv4-only network.

1. **Configure the backend.** Copy `.env.example` to `.env` at the repository root and set at least `DATABASE_URL` and `JWT_SECRET`. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` if you need the admin portal. Set `GOOGLE_API_KEY` to enable Gemini features. Keep `.env` private; it is Git ignored.

2. **Install and start the API** from the repository root:

   ```bash
   python -m venv .venv
   # Activate .venv using your shell, then:
   pip install -r requirements.txt
   uvicorn main:app --reload --host 127.0.0.1 --port 8010
   ```

   Startup initializes the PostgreSQL tables and indexes and creates or refreshes the configured admin account. API health: [http://127.0.0.1:8010/health](http://127.0.0.1:8010/health). Interactive API docs: [http://127.0.0.1:8010/docs](http://127.0.0.1:8010/docs).

3. **Install and start the frontend** in a second terminal:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Open [http://localhost:5173](http://localhost:5173). The frontend defaults to `http://127.0.0.1:8010`; set `VITE_API_URL` in `frontend/.env.local` when the API uses a different address.

4. **Try the workflow.** Create a patient account in the UI. Register a hospital and a doctor, then use the admin account to verify both. Have the doctor request affiliation and the hospital approve it. The patient can then book an appointment. Voice booking is at `/voice-booking` after patient sign-in; microphone availability depends on browser support and permission.

On Windows, `run_local_backend.cmd` and `run_local_frontend.cmd` are available as launch helpers after dependencies are installed.

### Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Supabase PostgreSQL connection string used by the API. |
| `JWT_SECRET` | Secret used to sign and verify access tokens. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Backend-only values used to create or refresh the admin account at startup. |
| `GOOGLE_API_KEY` | Enables Gemini interpretation, embeddings, and educational answers. |
| `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL` | Select Gemini text and embedding models. |
| `CORS_ORIGINS` | Comma-separated frontend origins allowed by the API. |
| `VITE_API_URL` | Backend address compiled into the frontend. |

See [`.env.example`](.env.example) and [`frontend/.env.example`](frontend/.env.example) for placeholders. Do not commit real credentials or use the example values in a deployment.

## API examples

| Endpoint | Purpose |
| --- | --- |
| `POST /signup`, `POST /login` | Patient registration and shared sign-in. |
| `GET /hospitals`, `GET /hospitals/{id}/doctors` | Patient-visible verified providers. |
| `POST /doctor/hospitals/{id}/apply` | Doctor affiliation request. |
| `GET /hospital/doctor-requests`, `PATCH /hospital/doctor-requests/{id}/{action}` | Hospital review of affiliation requests. |
| `GET /hospitals/{id}/doctors/{id}/slots`, `POST /appointments` | Slot availability and booking. |
| `POST /prescriptions`, `GET /patient/prescriptions/{id}/pdf` | Prescription creation and PDF download. |
| `POST /chatbot/ask` | Patient assistant for prescription or general health questions. |
| `POST /voice-booking/interpret` | Authenticated interpretation of an unclear booking answer. |

The full route list and schemas are available in FastAPI’s `/docs` page.

## Deployment

[`render.yaml`](render.yaml) defines a FastAPI backend and a static React frontend. Configure `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `GOOGLE_API_KEY` as backend environment variables; set the frontend origin in `CORS_ORIGINS` and point `VITE_API_URL` to the backend before building the frontend. Use the host platform's port for Uvicorn, and keep development secrets out of the deployed environment.

The repository also includes a Vercel SPA rewrite for frontend routes.

## Further reading

- [Resume points and interview explanations](docs/RESUME_AND_INTERVIEW_GUIDE.md)
- [Voice booking flow and slot conflict behavior](docs/VOICE_BOOKING_FLOW.md)
- [Voice agent backend](voice_agent/README.md) and [frontend](frontend/src/voice_agent/README.md)
- [Deployment blueprint](render.yaml)

## Scope and limitations

This is a portfolio project, not a medical device. Educational assistant responses are separated from recorded prescription facts and are not a diagnosis. Browser voice recognition may depend on the user’s browser speech service. PDF files are generated when requested; the database stores prescription records rather than uploaded PDF files.

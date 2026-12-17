# CityCare hospital management system

CityCare is a FastAPI + Supabase PostgreSQL backend with a React/Vite patient portal. It supports secure role-based accounts, hospital and doctor verification, approved doctor-hospital affiliations, appointment booking with patient age and a database-enforced double-booking guard, prescriptions, PDF downloads, a patient-isolated prescription assistant, and safeguarded general health education through Gemini.

## Run locally

1. Create a virtual environment and install the backend dependencies:

   `python -m venv .venv`

   `.venv\Scripts\pip install -r requirements.txt`

2. Copy `.env.example` to `.env`, configure the Supabase PostgreSQL session-pooler `DATABASE_URL`, and set a strong `JWT_SECRET`. Do not commit the resulting `.env` file.

   Set `ADMIN_EMAIL` to a valid email address and `ADMIN_PASSWORD` to a strong password. The backend creates or refreshes that admin account in the connected PostgreSQL database at startup. After changing either value, restart the backend. If you prefer to run it once, use `python -m scripts.seed_admin` with the same environment. Never put the admin password in source code or the frontend.

3. Run the API from the project root:

   `uvicorn main:app --reload --port 8010`

   API documentation is available at `http://127.0.0.1:8010/docs`.

4. In another terminal start the frontend:

   `cd frontend`

   `npm install`

   `npm run dev`

   Open `http://localhost:5173`.

   On Windows, `run_local_backend.cmd` and `run_local_frontend.cmd` start both services with the correct local database and API addresses.

## Demo workflow

The first user signup is a patient. Doctor registration is available through `POST /doctors/register`; an administrator verifies a doctor and hospital using the documented admin endpoints, then the doctor applies to the verified hospital. This ensures patients only see verified hospitals and doctor-hospital relationships approved by that hospital.

## Important production notes

- Set `JWT_SECRET` to a unique high-entropy value. The development fallback is intentionally unsuitable for deployment.
- Set backend `CORS_ORIGINS` to the deployed frontend origin and frontend `VITE_API_URL` to the deployed backend URL before building.
- Run the backend with `uvicorn main:app --host 0.0.0.0 --port $PORT` (or your platform's equivalent) without development reload.
- Configure `ADMIN_EMAIL` and `ADMIN_PASSWORD` as backend-only deployment secrets. The startup bootstrap creates or refreshes only the configured admin account; no public client can promote itself.
- The assistant keeps prescription answers patient-isolated. General questions send only the question—not prescriptions or patient records—to Gemini and are restricted to educational information.
- Prescription RAG uses 1,000-character chunks with 200-character overlap, Gemini embeddings, Supabase pgvector cosine search, and JWT-derived patient filtering. Responses include retrieved prescription sources and similarity scores.
- Run `python scripts/backfill_prescription_rag.py` to index prescriptions created before the semantic RAG upgrade.
- Prescription PDFs are generated on demand. Cloudinary credentials alone do not upload or persist PDFs.

# CityCare: resume points and interview explanations

This guide describes what the repository implements. Use the bullets that match **your own contribution** and that you can explain in an interview. The code supports the technical claims below; it does not establish who authored each change or provide measured performance gains. Do not add percentages, user counts, or clinical outcomes without evidence.

## Ready-to-use project entry

**CityCare | Hospital management and patient assistant**  
*React, FastAPI, Supabase PostgreSQL, pgvector, Gemini, JWT*

Choose **four or five** bullets that best match the job:

1. Built role-based patient, doctor, hospital, and admin workflows in React and FastAPI, with JWT-protected APIs and a two-stage doctor verification and hospital affiliation process.
2. Prevented appointment double booking with live slot checks and a PostgreSQL partial unique index on active hospital, doctor, date, and time combinations; returned HTTP `409` when a slot was taken.
3. Developed a patient-scoped prescription assistant using section-based chunking, Gemini embeddings, and pgvector similarity search, with source excerpts and a lexical retrieval fallback.
4. Created a guided voice appointment flow using browser speech APIs, local answer parsing, and bounded Gemini interpretation for unclear hospital, doctor, date, and time responses.
5. Implemented structured prescriptions in PostgreSQL and on-demand PDF generation, allowing patients to retrieve their own records after a consultation.
6. Added medicine-purpose explanations grounded in retrieved prescription context while keeping recorded treatment facts distinct from general educational information.
7. Organized deployment configuration for a FastAPI backend and React frontend, with environment-based secrets, CORS configuration, and admin account bootstrap.

The next sections explain and justify every bullet. They are **interview notes**, not text to paste into a one-page resume.

## 1. Four role-based workflows

**What:** The application has distinct patient, doctor, hospital, and admin portals. Patients book and review care; doctors handle appointments and prescriptions; hospitals handle affiliation requests; admins verify provider registrations.

**Why:** The participants have different authority. A hospital must control who is listed under its name, and a patient must see only providers cleared for that hospital.

**How:** The API issues JWTs containing a user ID and role. Protected routes call `require(...)`; routes also check ownership or affiliation where a role alone is insufficient. The React router directs each role to its portal. Hospital and doctor verification statuses are stored separately from the doctor–hospital application status.

**Explain in an interview:** “A doctor being verified by an admin is not enough to appear under Hospital A. The doctor must apply to Hospital A, and Hospital A must approve that specific application. The patient-facing doctor endpoint checks both conditions.”

**Code evidence:** [`commons/auth.py`](../commons/auth.py), [`core/apis/legacy_routes.py`](../core/apis/legacy_routes.py), [`frontend/src/main.jsx`](../frontend/src/main.jsx), [`core/database/database.py`](../core/database/database.py).

## 2. Appointment booking and slot conflicts

**What:** Patients can choose a hospital, doctor, date, and time and submit age, reason, and optional symptoms or temperature. Doctors can accept or reject requests; patients can cancel active ones.

**Why:** Two patients may view the same free time before either submits. A frontend check cannot stop both requests from arriving together.

**How:** The API checks the date, valid time list, verified hospital, verified doctor, and approved affiliation. PostgreSQL has a partial unique index on `(hospital_id, doctor_id, date, slot)` for `booked` and `confirmed` appointments. A uniqueness violation becomes HTTP `409`; the voice flow reloads available slots. The unique index is the final concurrency guard.

**Explain in an interview:** “Availability is a preview. At submission, both requests can race, so the database constraint decides which insert succeeds. The losing request gets a conflict response and chooses another slot.”

**Code evidence:** [`core/database/database.py`](../core/database/database.py), [`core/apis/legacy_routes.py`](../core/apis/legacy_routes.py), [`core/services.py`](../core/services.py), [`frontend/src/voice_agent/VoiceBookingAgentPage.jsx`](../frontend/src/voice_agent/VoiceBookingAgentPage.jsx).

## 3. Relational data model in Supabase PostgreSQL

**What:** Patient/admin accounts, doctors, hospitals, affiliations, appointments, prescriptions, and prescription chunks have separate tables.

**Why:** Each record has a different owner and lifecycle. Keeping affiliations separate permits one doctor to request access to more than one hospital, while each hospital sees only its own approvals.

**How:** PostgreSQL UUID keys and foreign keys connect the tables; unique indexes protect account email, hospital registration, doctor–hospital applications, and active booking slots. The backend uses `asyncpg` and initializes the schema and indexes on startup.

**Explain in an interview:** “The affiliation table stores a doctor ID, hospital ID, and status. The hospital’s verified doctor list filters applications by that hospital and `approved` status, then checks doctor verification.”

**Code evidence:** [`core/database/database.py`](../core/database/database.py), [`core/apis/legacy_routes.py`](../core/apis/legacy_routes.py), [`main.py`](../main.py).

## 4. Structured prescriptions and PDF access

**What:** Doctors save diagnosis, medicines, instructions, follow-up, and notes against an appointment. Patients can view their prescriptions and download a PDF.

**Why:** Digital records let patients retrieve treatment instructions later and give the assistant a structured source for answers.

**How:** The prescription endpoint checks that the doctor owns the appointment and that its status permits a prescription. The database stores the prescription fields and links them to appointment, patient, doctor, and hospital IDs. The PDF endpoint checks patient ownership and generates a ReportLab document from the saved record on request.

**Explain in an interview:** “The database stores the prescription, not a permanent PDF file. A patient-specific endpoint renders the current record into a PDF when the patient downloads it.”

**Code evidence:** [`core/apis/legacy_routes.py`](../core/apis/legacy_routes.py), [`services/pdf_service.py`](../services/pdf_service.py), [`core/database/database.py`](../core/database/database.py).

## 5. Prescription RAG with pgvector

**What:** The patient assistant retrieves relevant pieces of a patient’s prescriptions before answering questions about recorded care.

**Why:** Sending an entire record collection to a model makes answers less focused and risks mixing unrelated visits. A patient also needs to see which record supports an answer.

**How:** The service splits diagnosis, each medicine, instructions, follow-up, and doctor notes into labeled chunks, with a 1,000-character maximum and 200-character overlap. Gemini generates 768-dimensional embeddings. Supabase pgvector stores vectors and performs cosine-distance retrieval over up to five matching chunks. Queries filter by JWT-derived patient ID and can also filter by prescription ID. Returned source excerpts show the evidence. If embeddings or vector search are unavailable, token-based lexical retrieval is used.

**Explain in an interview:** “The patient ID comes from the authenticated token, not from a request body. It is included in the vector query, so retrieval is limited to that patient’s rows before an answer is assembled.”

**Code evidence:** [`services/rag_service.py`](../services/rag_service.py), [`rag/embeddings/embedding_service.py`](../rag/embeddings/embedding_service.py), [`core/database/database.py`](../core/database/database.py), [`core/apis/legacy_routes.py`](../core/apis/legacy_routes.py).

## 6. Medicine information with a clear source boundary

**What:** The assistant can answer what a medicine in the patient’s prescription is generally used for, alongside recorded dose, frequency, and instructions.

**Why:** Patients may understand a medicine name less easily than a clinician does, but general medicine information must not be mistaken for their doctor’s personal treatment decision.

**How:** The request is routed to the prescription path when it refers to a saved prescription or a named medicine. Retrieved prescription chunks supply recorded facts. A Gemini prompt labels recorded facts separately from general medicine information and forbids dose changes or new prescriptions. For many direct record questions, deterministic responses repeat the stored data.

**Explain in an interview:** “The bot can say what a medicine is commonly used for. It cannot infer why this doctor chose it unless the record says so, and it cannot tell the patient to change their dose.”

**Code evidence:** [`services/rag_service.py`](../services/rag_service.py), [`services/general_health_service.py`](../services/general_health_service.py), [`core/services.py`](../core/services.py).

## 7. Voice-guided booking

**What:** A signed-in patient can complete the appointment form through a numbered spoken dialogue, with typed and clickable alternatives.

**Why:** Voice input offers another way to complete a multi-field form, while visible steps and alternatives help when a browser cannot recognize speech reliably.

**How:** The frontend uses browser `SpeechRecognition` and `speechSynthesis`, local parsers for dates and times, and a step controller for hospital, doctor, date, slot, age, reason, optional temperature, optional symptoms, and final confirmation. If local parsing cannot resolve one of the first four fields, an authenticated backend endpoint asks Gemini to select from allowed options. The app validates the model response against current choices. Age, reason, symptoms, and confirmation remain in the app’s own step logic. Submission uses the same appointment API as the form.

**Explain in an interview:** “The model is an interpreter, not an agent with booking authority. It cannot skip steps or insert an appointment. The backend still verifies the selected provider and the database still enforces slot uniqueness.”

**Code evidence:** [`frontend/src/voice_agent/`](../frontend/src/voice_agent/), [`voice_agent/`](../voice_agent/), [voice booking flow](VOICE_BOOKING_FLOW.md).

## 8. Configuration and deployment

**What:** The repository has separate frontend and backend configuration, a Render blueprint, and a startup path for creating the configured admin account.

**Why:** API keys, database passwords, JWT secrets, and admin credentials need to stay outside browser bundles and source control. The frontend needs the correct API origin after deployment.

**How:** Backend secrets come from environment variables; the frontend reads `VITE_API_URL` at build time. The API configures CORS origins. On startup, it initializes the PostgreSQL schema and creates or refreshes the configured admin user. The Render blueprint defines a Python API and static frontend.

**Explain in an interview:** “The admin password is never placed in the frontend. The backend reads it from its environment, hashes it, and stores only the hash in PostgreSQL.”

**Code evidence:** [`render.yaml`](../render.yaml), [`main.py`](../main.py), [`services/admin_bootstrap.py`](../services/admin_bootstrap.py), [`.env.example`](../.env.example), [`frontend/src/api/client.js`](../frontend/src/api/client.js).

## How to choose points for a resume

- For a **backend** role, lead with the booking constraint, role and affiliation checks, and PostgreSQL schema.
- For an **AI or RAG** role, lead with patient-scoped retrieval, source attribution, and the medicine-information boundary.
- For a **full stack** role, include the four portals, the end-to-end care flow, and voice booking.
- Keep each resume bullet to one or two lines. Use the longer “What / Why / How” explanations in an interview or portfolio discussion.
- Add a metric only after measuring it. The repository does not currently document a validated latency, accuracy, usage, or adoption figure.

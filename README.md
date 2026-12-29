# Talim

## Give me five minutes and you'll order coffee in Kannada tonight.
Learn it. Prove it. Use it

# Live Link
**[Try Talim live](https://talim-ai-murex.vercel.app/)**

# Talim

I built Talim because I wanted learning to feel less like sitting through a course and more like having a teacher to turn to when I'm stuck. It is a voice-first learning academy that helps you learn one useful concept, practise it, and put it to work in a situation that matters to you.

Your teacher is **Sage**. Tell Sage what you want to learn and where you are starting from, and Talim builds a learning path around your goal. You can ask questions along the way, speak or type your answers, and take what you have learned into a Gym: a practical challenge designed to feel closer to real life.

The name *Talim* comes from the Hindi and Urdu word for education. This project was built for the Sarvam AI Year-End Hackathon 2026.
## Sarvam products used
- ## Sarvam Prism identifies the subject and, for language lessons, the language you want to learn.
- ## Sarvam 105B creates learning plans, lessons, and quizzes, answers questions, and evaluates practice attempts.
- ## Saaras v4 transcribes your speech as you talk.
- ## Bulbul v4 Flash voices Sage and the characters you practise with.
- ## Sarvam Dictate turns spoken reflections into written notes.
- ## Sarvam Translate (Mayura) handles short translations between languages.
## What you can learn

- **Languages:** practise phrases and conversations for everyday situations. Sage can show romanized text to make unfamiliar scripts easier to read.
- **Maths:** explore ideas such as algebra, equations and graphs.
- **Coding:** work through programming concepts, code and debugging exercises.
- **Public speaking:** practise openings, presentations and handling questions.

Your journey starts with onboarding. Sage asks about your goal and experience, then a Learning Designer generates modules, objectives, assessments and Gyms. In the Academy, Sage teaches on a live board and answers doubts. In a Gym, you practise using the skill in a scenario. The broader journey also includes a Championship challenge and progress reporting.

## How Talim is built

```mermaid
flowchart TB
    User["Learner: speak or type"] --> Browser["Next.js frontend<br/>Onboarding · Academy · Gyms"]
    Browser -- "HTTP: profiles, plans, lessons, attempts" --> API["FastAPI backend"]
    Browser -- "WebSocket: audio and live transcripts" --> Voice["Voice routes"]
    API -- "plan, teacher turn, assessment" --> Graph["LangGraph controller<br/>load context and route event"]
    Graph --> Designer["Learning Designer<br/>build and validate plans"]
    Graph --> Teacher["Teacher / Sage<br/>responses and tool requests"]
    Graph --> Evaluator["Evaluator<br/>validate and score attempts"]
    Evaluator --> Progression["Progression service<br/>mastery, badges, unlocks"]
    API -- "lesson and test generation" --> Teacher
    Designer & Teacher & Evaluator --> Chat["Sarvam 105B<br/>structured generation"]
    Voice --> Speech["Sarvam Saaras v4<br/>speech-to-text"]
    Voice --> TTS["Sarvam Bulbul v4 Flash<br/>text-to-speech"]
    API & Graph & Progression --> Data["SQLAlchemy repositories<br/>SQLite or PostgreSQL"]
```

The controller routes each product event to the appropriate role. The Learning Designer generates and validates a structured plan; Sage uses the learner's context to teach and can request a validated UI tool; and the Evaluator produces a scorecard for submitted attempts. Progression is handled by backend rules rather than by the model deciding to award badges or unlock challenges.

For voice input, the browser captures audio and streams it through the backend to Saaras. Partial transcripts can appear while you speak, and speech detection finishes the turn after a pause. Sage's speech is streamed back from Bulbul, with a complete-file fallback. The Sarvam API key stays on the backend.

The frontend is built with Next.js, React, TypeScript and Tailwind CSS. The backend uses FastAPI, LangGraph, Pydantic and SQLAlchemy. SQLite is the default for local development; a PostgreSQL URL can be configured for other environments.

## Run it locally

You will need:

- Node.js 24 and Corepack with pnpm (the project specifies pnpm 12.3.4).
- Python 3.11 or newer.
- A [Sarvam API key](https://dashboard.sarvam.ai/) with access to the chat and voice services used by the app.
- A browser with microphone permission for voice features. `localhost` is suitable for local microphone access.

### 1. Get the project and configure the backend

Clone the repository and enter its root:

```bash
git clone https://github.com/anshumanNitk/TalimAI.git
cd TalimAI
```

Create `backend/.env` using the example as a guide. Add your own key; do not commit this file or put the key in frontend environment variables.

```dotenv
# backend/.env
SARVAM_API_KEY=your_sarvam_api_key
```

The app also reads a root `.env`. For local development, you do not need a separate database server: the default database is `backend/talim.db`. See [`backend/.env.example`](backend/.env.example) for optional database, authentication, CORS and cookie settings.

### 2. Start the backend

In a terminal, from the repository root:

**Windows PowerShell**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**macOS / Linux**

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Leave this terminal running. Visit [http://localhost:8000/health](http://localhost:8000/health) to check the API and whether a Sarvam key is configured. Interactive API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

### 3. Start the frontend

Open a second terminal in the repository root:

```bash
cd frontend
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), then enter the Academy. Keep both terminals running. If your Node installation does not include Corepack, install it with `npm install --global corepack` before running the commands above.

For a local browser on `localhost` or `127.0.0.1`, the frontend normally connects to the same hostname on port `8000`. You can explicitly set the backend in `frontend/.env.local` if needed:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

Restart the frontend after changing this value. The provided [`frontend/.env.example`](frontend/.env.example) points to the deployed backend, so change it to the local URL if you copy it for local development. The URL is public configuration, not a place for credentials. Use the same hostname for the frontend and backend when possible so session cookies work as expected.

### 4. Try a lesson

1. Enter your name, choose a subject and tell Sage your goal.
2. Wait for the new learning plan, then open an Academy module.
3. Tap the microphone and allow access when prompted. Speak when the app shows that it is listening; the turn finishes after a pause. Typing is available too.
4. Ask a doubt or try a Gym after the lesson.

Microphone permission, device startup and network connections can affect response time. After a successful voice turn, Talim keeps the microphone track disabled and disconnected for up to 20 seconds so a follow-up can start sooner. No audio is captured or sent during this pause. You can release it immediately with **Release mic**; it is also released when the page is hidden or closed. Live voice requires a backend deployment that supports WebSockets; browser and server connections to Sarvam also require network access.

## Tests

Run the backend tests that do not call the live Sarvam API:

```bash
cd backend
python -m pytest -q -m "not live"
```

Use the virtual environment's Python executable shown above if it is not activated. Tests marked `live` call Sarvam and need a working API key and network access.

For the frontend microphone buffering check and TypeScript validation:

```bash
cd frontend
node --test tests/live-voice.test.cjs
corepack pnpm exec tsc --noEmit
```

## Project map

```text
frontend/
  app/                 Pages and routes
  components/          Onboarding, lessons, tests and Gyms
  lib/                 API client, voice helpers and shared data
  public/              Images and other static assets
backend/
  app/api/             HTTP and WebSocket routes
  app/agents/          Sage and the Evaluator
  app/graph/           LangGraph controller and state
  app/services/        Learning Designer, voice and progression
  app/repositories/    Learner data access
  app/schemas/         Pydantic contracts
  migrations/          Alembic database migrations
  tests/               Backend tests, including optional live checks
```

## Current prototype notes

- Finishing onboarding starts a fresh learning path for that learner. The demo `/api/reset` endpoint still deletes **all** learner data in the configured database if explicitly called; do not expose it on a shared or production database.
- Authentication is optional and disabled by default. Enabling it requires configuring a strong `AUTH_SECRET` and appropriate cookie settings; review the demo reset endpoint before using authenticated or shared data.
- Some screens have local demo fallbacks. Coding validation is a static/demo check and does not execute learner code in an isolated runtime.
- Generated content, transcription, speech and network latency depend on external services. Local transliteration fallbacks are approximate, and LangGraph checkpoints are in memory rather than durable conversation storage.

---

Talim is an experiment in making learning feel more personal: a teacher you can talk to, a path built around your goal, and a place to practise what you learn.

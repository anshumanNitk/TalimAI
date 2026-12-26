# Talim — Learn it. Prove it. Use it.

> **Sarvam AI Year-End Hackathon 2026**

**Talim** (from the Hindi/Urdu *talīm* — "education") is a voice-first AI academy for people with a **short attention span**.

Nobody has forty minutes to watch a lecture. Talim doesn't ask for them. It teaches **one small skill at a time**, checks that you actually got it, then drops you into a real situation to prove it — and remembers exactly where you struggled.

---

## The problem

People don't fail to learn because they're lazy. They fail because:

- **Attention is short.** A 40-minute video loses most people in the first 90 seconds.
- **Courses are one-size-fits-all.** They don't know your level, your goal, or the real situation you're trying to handle.
- **Watching ≠ doing.** You can nod along to a lesson and still freeze when it's your turn.
- **Progress is invisible.** "I watched 12 videos" is not evidence that you can do anything.

## The idea

Talim is a **personal teacher that knows your limits** — and works inside them.

1. **Onboarding** — Sage (your teacher) gets to know you: your name, your level, and the *real-world situation* you want to handle. You can **talk to Sage** (mic on by default) or type.
2. **Learning plan** — a Learning Designer agent turns your goal into a curriculum: modules, learning objectives, Academy tests, Gyms, and a final Championship built around *your* original problem.
3. **Academy** — Sage teaches live on the board, one concept at a time, and **speaks** every line. Ask a doubt and Sage **pauses the lecture** and explains it out loud, in real time.
4. **Gym village** — separate Gyms, each a practical situation (order food in Kannada, shape a parabola, debug a loop, give a project update). Clear a Gym and you earn its badge and unlock the next one.
5. **Championship** — a harder, varied version of the real problem you described at onboarding.
6. **Final report** — evidence-backed progress from baseline to final challenge.

**The core loop:** *Sage teaches → you pass the test → you use it in a real situation.*

---

## What makes it different

| Typical course | Talim |
|---|---|
| 40-minute videos | 1 concept, 1 board, 1 check |
| Same path for everyone | Plan generated from *your* goal + original problem |
| Passive watching | Live teaching + interactive tools + timed tests |
| Text-only | **Voice-first** — Sage speaks, you speak |
| "Completed" badge | Evidence-backed scorecards, mastery, misconceptions |
| One generic quiz | Academy tests ≠ Gym challenges ≠ Championship |

### The agent decides the tool — not the lesson

Talim's Teacher agent chooses **whether** a learner-facing tool is useful, **which** one, and **when** to open/update/close it — from a validated registry (graph, equation solver, code panel, trace table, studios, gym activities). A plain-language question gets a plain-language answer; a "show me the curve" gets the graph. The model never emits UI code — only a validated tool ID + config.

---

## Application

### The journey

```
Onboarding → Learning Plan → Academy (teach + test) → Gym Village → Championship → Final Report
```

### Tracks

- **Kannada** — spoken language, real situations (auto stand, darshini, silk market)
- **Maths** — graphs & equations (quadratics, simultaneous equations)
- **Coding** — logic & code (loops, bugs, tracing, shipping a function)
- **Public Speaking** — openings, project updates, handling tough questions

### Voice

- **Mic on by default** in onboarding — have a conversation with Sage, or type.
- **Sage speaks** every lesson line and every doubt answer (Bulbul v4 Flash).
- **Ask a doubt** → the lecture pauses, Sage answers **out loud**, then you resume.
- **Language selector** — English by default; pick a language and the models understand and reply in it (you're being tested on it).

### Memory that actually remembers

Talim tracks a full learner memory (Pydantic v2 + PostgreSQL):

- **Definitions** — curriculum, assessments, gyms, situations, badges
- **Learner records** — attempts, scorecards, mistakes, evidence, mastery, misconceptions, badges
- **Current state** — where you are right now (module, gym, situation, active playground)

A scorecard records *one* result. Mastery aggregates evidence across attempts. A mistake belongs to an attempt; a misconception is a recurring misunderstanding. Hints and retries are tracked so **independent** performance is distinguishable from **assisted** performance.

---

## Tech stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript 5.7, Tailwind CSS v4, Lucide icons, pixel-art UI kit |
| **API backend** | FastAPI, Uvicorn, Pydantic v2 |
| **Main LLM** | Sarvam **`sarvam-105b`** via `langchain-sarvam` (`ChatSarvam`) |
| **Speech-to-text** | Sarvam **Saaras v4** (`saaras:v4`) |
| **Text-to-speech** | Sarvam **Bulbul v4 Flash** (`bulbul:v4-flash`) |
| **Orchestration** | LangGraph (explicit workflow, bounded tool loop, checkpointed threads) |
| **Database** | PostgreSQL (SQLAlchemy async + asyncpg), Alembic migrations, JSONB; SQLite fallback for local dev |
| **Validation** | Pydantic v2 (canonical memory + agent I/O + UI-action contracts) |
| **Testing** | pytest, pytest-asyncio, httpx |

> **No secrets in the browser.** The Sarvam API key lives only on the backend, read from the environment (`SARVAM_API_KEY`).

---

## Agent architecture

Talim uses **three logical AI roles** and **one deterministic controller**. Agents never call each other freely — the controller routes each product event to the right role.

```
                    ┌─────────────────────────────┐
                    │   Talim Frontend (Next.js)  │
                    └──────────────┬──────────────┘
                                   │ REST
                    ┌──────────────▼──────────────┐
                    │      FastAPI Backend        │
                    └──────────────┬──────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │   LangGraph Orchestrator    │
                    │  load context → route event │
                    └───┬──────────┬──────────┬───┘
                        │          │          │
              ┌─────────▼──┐  ┌────▼─────┐  ┌─▼──────────┐
              │  Learning  │  │ Teacher  │  │ Evaluator  │
              │  Designer  │  │  (Sage)  │  │            │
              └─────┬──────┘  └────┬─────┘  └─────┬──────┘
                    │              │              │
              ┌─────▼──────┐  ┌────▼─────┐  ┌─────▼──────┐
              │  Learning  │  │ Teaching │  │ Evaluation │
              │   tools    │  │  tools   │  │   tools    │
              └─────┬──────┘  └────┬─────┘  └─────┬──────┘
                    └──────────────┼──────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │  Sarvam 105B (chat + tools  │
                    │  + structured output)       │
                    └──────────────┬──────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │         PostgreSQL          │
                    └─────────────────────────────┘
```

### 1. Application Controller (deterministic — not an LLM)

- Resolves the trusted learner identity (never model-chosen)
- Loads learner memory from PostgreSQL
- Routes the event: `plan` → Learning Designer, `teacher_turn` → Teacher, `assessment_submitted` → Evaluator
- Validates every agent output against Pydantic contracts
- Runs the **deterministic progression service** (badges, unlocks, championship gating)
- Enforces a **bounded tool loop** (max 3 iterations)

### 2. Learning Designer

Turns the learner's profile + original problem into a structured plan:

- `Curriculum` (modules, subtopics, learning objectives)
- Academy `Assessment`s (`stage="academy"`)
- `GymDefinition`s + `Situation`s with supported `PlaygroundConfig` templates
- Badges and a `ChampionshipMemory` linked to the original problem

Uses a **nested draft schema** (situations inside gyms) so the model doesn't have to invent cross-reference keys; the service flattens it into canonical models and validates every reference. A bounded repair loop fixes inconsistent drafts.

### 3. Teacher / Sage

One consistent teaching identity across onboarding, Academy, Gym and Championship:

- Stage-aware instructions (teaching vs. assessment vs. gym roleplay)
- Contextual tool registry — the model chooses **no tool, one tool, or none**
- Answers doubts, explains scorecards, presents the Championship
- **Never** finalises scores, sets pass/fail, unlocks Gyms or awards badges

### 4. Evaluator

Invoked only when an attempt is submitted:

1. Runs **deterministic validators first** (MCQ, numeric, math expression, coding static check, speech transcript)
2. Asks Sarvam for a structured `ScoreCard` using the rubric + evidence
3. Validates score bounds, criterion/item references, and recomputes the verdict from `pass_score`
4. Persists the scorecard, links the attempt, updates mastery, records misconceptions

> Coding validation is a **static/demo check** (`executed: false`) — no model-generated code is executed in the API process.

### Deterministic progression (no LLM)

- Academy pass → updates progress, **never** awards a Gym badge
- Gym pass → clears the Gym, awards its badge **exactly once** (DB unique constraint), unlocks the next Gym
- Championship unlocks only when all curriculum Gyms are cleared
- Final report compares baseline vs. Championship

### Backend tools vs. frontend tools

Two separate systems, deliberately:

- **Backend tools** — typed Python functions the agents call (read/write learner memory via repositories, never raw SQL)
- **Frontend tools** — validated UI capabilities (`lesson.graph`, `lesson.solve`, `lesson.code`, `lesson.trace`, `studio.maths`, `studio.coding`, `gym.*`, `assessment.academy_module_test`) that the Teacher may request; the backend validates domain/stage/assessment policy and returns a typed `UIAction`

---

## Project structure

```
talimAI/
├── frontend/                 # Next.js app (approved pixel-art UI)
│   ├── app/                  # routes: /, /academy
│   ├── components/           # onboarding, classroom, gym, studios, module test…
│   ├── lib/                  # api client, voice, language, lesson/gym data
│   └── public/               # Sage, avatars, scenes, portraits
├── backend/
│   ├── app/
│   │   ├── api/              # FastAPI routes + trusted user dependency
│   │   ├── agents/           # teacher.py, evaluator.py
│   │   ├── graph/            # LangGraph state, nodes, workflow
│   │   ├── services/         # learning_designer, playground_registry,
│   │   │                     # progression, sarvam, voice, validators
│   │   ├── schemas/          # canonical memory + agent I/O + UI actions
│   │   ├── repositories/     # typed DB access
│   │   ├── db/               # SQLAlchemy models, session
│   │   └── tools/            # memory tools for agents
│   ├── migrations/           # Alembic
│   ├── scripts/              # Sarvam smoke tests
│   └── tests/                # 110 tests (unit + live)
├── learner_memory_architecture.md
└── README.md
```

---

## Running locally

### Prerequisites

- Node.js 24 + Corepack (pnpm 12.3.4)
- Python 3.11+ (tested on 3.14)
- A Sarvam API key

### 1. Environment

Create `.env` at the repo root (never commit it):

```env
SARVAM_API_KEY=your_key_here
```

### 2. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
python -m alembic upgrade head  # creates the local SQLite DB
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. Frontend

```bash
cd frontend
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open **http://localhost:3000**.

### Tests

```bash
cd backend
python -m pytest -q
```

---

## API surface

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/onboarding` | Save profile + original problem |
| `GET` | `/api/profile` | Load profile + original problem |
| `POST` | `/api/plan` | Generate a learning plan (Learning Designer) |
| `GET` | `/api/plan` | Load the latest curriculum |
| `POST` | `/api/teacher/turn` | One Teacher turn (LangGraph) |
| `POST` | `/api/lesson` | Generate a live lesson |
| `POST` | `/api/attempts` | Create an assessment attempt |
| `POST` | `/api/attempts/{id}/submit` | Submit → evaluate → progress |
| `GET` | `/api/attempts/{id}/scorecard` | Fetch a scorecard |
| `GET` | `/api/progress` | Gyms, badges, mastery, championship |
| `GET` | `/api/championship/report` | Baseline vs. final comparison |
| `POST` | `/api/voice/transcribe` | Saaras v4 speech-to-text |
| `POST` | `/api/voice/speak` | Bulbul v4 Flash text-to-speech |
| `GET` | `/api/voice/audio/{id}` | Serve generated audio |

---

## Status & honest notes

- **110 backend tests passing** (unit + live Sarvam calls), frontend builds clean.
- **Auth is a placeholder** (`X-User-Id` header / demo learner) — real auth is future work.
- **PostgreSQL** is the production target; local dev uses a SQLite fallback (`DATABASE_URL` switches it).
- **Coding "run"** is a static/demo check, not real sandboxed execution.
- **LangGraph checkpoints** are in-memory (`MemorySaver`); learner memory always lives in PostgreSQL.
- Some frontend screens still use local demo content as a fallback when the backend is offline.

---

## Built for the Sarvam AI Year-End Hackathon

Talim is a bet that **the future of learning is a conversation, not a curriculum** — a teacher that speaks your language, notices when you're lost, pauses to explain, and makes you prove it in the real world.

*Learn it. Prove it. Use it.*

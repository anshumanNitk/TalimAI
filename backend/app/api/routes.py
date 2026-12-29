"""FastAPI routes connecting the frontend to the backend agents.

All routes resolve the learner from trusted context (``get_current_user_id``),
never from a model-chosen id. Sarvam credentials stay on the server.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, AsyncIterator

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id
from app.agents.teacher import Teacher
from app.core.config import get_settings
from app.db.session import SessionLocal, get_db
from app.graph.workflow import run_event
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.api_requests import OnboardingProfileRequest
from app.services.auth_service import get_auth_service, hash_password, verify_password
from app.services.curriculum_view import build_curriculum_view, build_gyms_view
from app.services.progression_service import ProgressionService
from app.services.prism_service import get_prism_service
from app.services.reset_service import (
    reset_all_data,
    reset_learner_data,
)
from app.services.translate_service import get_translate_service
from app.services.transliterate import transliterate as _transliterate
from app.services.tts_stream_service import get_tts_stream_service
from app.services.voice_service import VoiceService, get_voice_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["talim"])

# Track -> (learning_domain, learning_topic)
_TRACK_MAP: dict[str, tuple[str, str]] = {
    "kannada": ("language", "kannada"),
    "maths": ("mathematics", "mathematics"),
    "coding": ("coding", "coding"),
    "public_speaking": ("public_speaking", "public_speaking"),
}


# ---------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------


class PlanRequest(BaseModel):
    domain: str
    topic: str
    goal: str
    original_problem_id: str | None = None
    original_problem_description: str | None = None
    experience_level: str | None = None
    preferred_language: str | None = None
    # Explicitly replace old generated modules, gyms and progress.
    replace_existing: bool = False


class TeacherTurnBody(BaseModel):
    session_id: str
    message: str
    language: str = "English"
    stage: str = "academy"
    module_id: str | None = None
    subtopic_id: str | None = None
    learning_objective_id: str | None = None
    gym_id: str | None = None
    situation_id: str | None = None
    assessment_id: str | None = None
    assessment_active: bool = False
    allowed_tool_ids: list[str] | None = None


class AttemptCreateBody(BaseModel):
    assessment_id: str
    stage: str = "academy"
    gym_id: str | None = None
    situation_id: str | None = None


class AnswerBody(BaseModel):
    assessment_item_id: str
    response_type: str = "text"
    text_response: str | None = None
    structured_response: dict[str, Any] = Field(default_factory=dict)
    artifact_ref: str | None = None
    hints_used: int = 0
    time_taken_seconds: int | None = None


class AttemptSubmitBody(BaseModel):
    answers: list[AnswerBody] = Field(default_factory=list)
    hints_used: int = 0
    retries: int = 0


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------


class RegisterBody(BaseModel):
    email: str
    password: str = Field(min_length=6)


class LoginBody(BaseModel):
    email: str
    password: str


def _set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,  # type: ignore[arg-type]
        max_age=settings.auth_token_ttl_seconds,
        path="/",
    )


@router.post("/auth/register")
async def register(
    body: RegisterBody,
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    """Create an account and start a session."""
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Invalid email.")
    if await repo.get_user_by_email(db, email) is not None:
        raise HTTPException(status_code=409, detail="Email already registered.")
    user = await repo.create_user(
        db, email=email, password_hash=hash_password(body.password)
    )
    await db.commit()
    token = get_auth_service().create_token(user.id)
    resp = JSONResponse({"user_id": user.id, "email": user.email})
    _set_session_cookie(resp, token)
    return resp


@router.post("/auth/login")
async def login(
    body: LoginBody,
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    """Authenticate and start a session."""
    user = await repo.get_user_by_email(db, body.email.strip().lower())
    if user is None or not user.password_hash or not verify_password(
        body.password, user.password_hash
    ):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = get_auth_service().create_token(user.id)
    resp = JSONResponse({"user_id": user.id, "email": user.email})
    _set_session_cookie(resp, token)
    return resp


@router.post("/auth/logout")
async def logout() -> JSONResponse:
    """Clear the session cookie."""
    settings = get_settings()
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(settings.auth_cookie_name, path="/")
    return resp


@router.get("/auth/me")
async def me(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return the authenticated user."""
    user = await repo.get_user(db, user_id)
    return {"user_id": user_id, "email": user.email if user else None}


# ---------------------------------------------------------------------------
# Demo reset (no learner data is retained between page loads)
# ---------------------------------------------------------------------------


@router.post("/reset")
async def reset_demo_data(
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Wipe all learner data so a refresh starts from a clean slate.

    Called by the frontend on page load. This is a demo-only endpoint: it
    guarantees one browser never sees another browser's profile, curriculum or
    progress, and that stale memory never leaks into a new session.
    """
    await reset_all_data(db)
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Onboarding / profile
# ---------------------------------------------------------------------------


@router.post("/onboarding")
async def save_onboarding(
    body: OnboardingProfileRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Save the onboarding profile and (if provided) the original problem."""
    domain, topic = _TRACK_MAP.get(body.track, ("language", body.track))
    # Dynamic selections from onboarding override the track defaults.
    if body.domain:
        domain = body.domain
    if body.topic:
        topic = body.topic

    # The final onboarding hand-off must always start a new journey. This also
    # handles a learner selecting the same topic twice: no old modules,
    # progress or chat memory can leak into the new plan.
    previous = await repo.get_user_profile(db, user_id)
    if body.fresh_start or (
        previous is not None
        and (previous.learning_domain != domain or previous.learning_topic != topic)
    ):
        await reset_learner_data(db, user_id)

    persona = m.UserPersona(
        user_id=user_id,
        name=body.name,
        avatar_id=body.avatar,
        learning_domain=domain,  # type: ignore[arg-type]
        learning_topic=topic,
        goals=[body.goal] if body.goal else [],
        experience_level=body.level,
        description=body.description,
        preferred_language=body.preferred_language,
    )
    await repo.save_user_profile(db, persona)

    original_problem_id = None
    if body.original_problem and body.original_problem.strip():
        problem = m.OriginalProblem(
            user_id=user_id,
            raw_description=body.original_problem.strip(),
            domain=domain,  # type: ignore[arg-type]
            topic=topic,
            desired_outcome=body.goal or "",
        )
        await repo.save_original_problem(db, problem)
        original_problem_id = problem.id

    await db.commit()
    return {
        "saved": True,
        "user_id": user_id,
        "domain": domain,
        "topic": topic,
        "original_problem_id": original_problem_id,
    }


@router.get("/profile")
async def get_profile(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    persona = await repo.get_user_profile(db, user_id)
    problem = await repo.get_original_problem(db, user_id)
    return {
        "profile": persona.model_dump(mode="json") if persona else None,
        "original_problem": problem.model_dump(mode="json") if problem else None,
    }


# ---------------------------------------------------------------------------
# Onboarding intent (Sarvam Prism)
# ---------------------------------------------------------------------------


class IntentBody(BaseModel):
    text: str


@router.post("/onboarding/intent")
async def onboarding_intent(
    body: IntentBody,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Classify the learner's free-form goal into a domain + language (Sarvam Prism)."""
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Empty text.")
    try:
        result = get_prism_service().classify_intent(body.text)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Intent classification failed: {exc}") from exc
    return result


class TranslateBody(BaseModel):
    text: str
    source_language_code: str = "en-IN"
    target_language_code: str = "hi-IN"


@router.post("/translate")
async def translate_text(
    body: TranslateBody,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Translate short text with Sarvam Translate (Mayura)."""
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Empty text.")
    try:
        return get_translate_service().translate(
            body.text,
            source_language_code=body.source_language_code,
            target_language_code=body.target_language_code,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Translation failed: {exc}") from exc


# ---------------------------------------------------------------------------
# Learning plan
# ---------------------------------------------------------------------------


@router.post("/plan")
async def create_plan(
    body: PlanRequest,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Generate and persist a learning plan via the Learning Designer."""
    result = await run_event(
        SessionLocal,
        {
            "event": "plan",
            "user_id": user_id,
            "domain": body.domain,
            "topic": body.topic,
            "goal": body.goal,
            "original_problem_id": body.original_problem_id,
            "original_problem_description": body.original_problem_description,
            "experience_level": body.experience_level,
            "preferred_language": body.preferred_language,
            "replace_existing": body.replace_existing,
        },
        thread_id=f"plan-{user_id}",
    )
    if result.get("kind") == "error":
        raise HTTPException(status_code=502, detail=result.get("error"))
    return result


@router.get("/plan")
async def get_plan(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    curriculum = await repo.get_latest_curriculum_for_user(db, user_id)
    return {"curriculum": curriculum.model_dump(mode="json") if curriculum else None}


# ---------------------------------------------------------------------------
# Curriculum view (backend-generated curriculum for the Curriculum screen)
# ---------------------------------------------------------------------------


@router.get("/curriculum")
async def get_curriculum_view(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return the learner's active curriculum with subtopics, objectives and mastery.

    When no curriculum exists yet, ``curriculum`` is ``None`` and ``modules`` is
    empty — the frontend shows a "being prepared" state instead of demo data.
    """
    curriculum = await repo.get_latest_curriculum_for_user(db, user_id)
    if curriculum is None:
        return {
            "curriculum": None,
            "modules": [],
            "assessments": [],
            "progress": {"completed_modules": [], "in_progress_modules": [], "mastery": []},
        }

    mastery = await repo.list_mastery(db, user_id)
    completed_modules = await repo.list_completed_module_ids(db, user_id)
    assessments: dict[str, m.Assessment] = {}
    for aid in curriculum.assessment_ids:
        definition = await repo.get_definition_for_user(db, user_id, aid)
        if definition and definition[0] == "assessment":
            assessments[aid] = m.Assessment.model_validate(definition[1])

    return build_curriculum_view(curriculum, mastery, assessments, completed_modules)


class ModuleCompleteBody(BaseModel):
    score: float | None = None


@router.post("/curriculum/modules/{module_id}/complete")
async def complete_module(
    module_id: str,
    body: ModuleCompleteBody | None = None,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Record Academy module completion in mastery progress.

    Updates only objective mastery for the module's subtopics. It never touches
    Gym progress or badge awards — Academy and Gym progression stay separate.
    """
    curriculum = await repo.get_latest_curriculum_for_user(db, user_id)
    if curriculum is None:
        raise HTTPException(status_code=404, detail="No curriculum found.")
    module = next((mod for mod in curriculum.modules if mod.id == module_id), None)
    if module is None:
        raise HTTPException(status_code=404, detail="Module not found.")

    if module_id in await repo.list_completed_module_ids(db, user_id):
        return {"ok": True, "module_id": module_id, "objectives_updated": []}

    subtopics_by_id = {s.id: s for s in curriculum.subtopics}
    existing = {
        mp.learning_objective_id: mp for mp in await repo.list_mastery(db, user_id)
    }
    score = body.score if body and body.score is not None else 1.0
    score = max(0.0, min(1.0, score))

    updated: list[str] = []
    for sid in module.subtopic_ids:
        sub = subtopics_by_id.get(sid)
        if sub is None:
            continue
        for obj in sub.learning_objectives:
            if obj.id in updated:
                continue
            mp = existing.get(obj.id)
            if mp is None:
                mp = m.MasteryProgress(
                    user_id=user_id,
                    learning_objective_id=obj.id,
                    subtopic_id=sub.id,
                )
            mp.attempt_count += 1
            mp.mastery_score = round(max(mp.mastery_score, score), 4)
            if mp.mastery_score >= 0.8:
                mp.status = "mastered"
                mp.independent_passes += 1
            elif mp.mastery_score >= 0.5:
                mp.status = "developing"
            else:
                mp.status = "learning"
            mp.subtopic_id = sub.id
            await repo.upsert_mastery(db, mp)
            updated.append(obj.id)

    await repo.save_learning_event(
        db,
        m.LearningEvent(
            user_id=user_id,
            event_type="module_completed",
            module_id=module_id,
            details={"objectives": updated, "score": score},
        ),
    )
    await db.commit()
    return {"ok": True, "module_id": module_id, "objectives_updated": updated}


# ---------------------------------------------------------------------------
# Gym Village view (backend-generated Gym definitions + situations)
# ---------------------------------------------------------------------------


@router.get("/gyms")
async def get_gyms_view(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return the learner's Gym definitions, situations, progress and badges.

    The number of Gyms comes from the saved curriculum — never from local demo
    data. The Championship is returned separately from ordinary Gyms.
    """
    curriculum = await repo.get_latest_curriculum_for_user(db, user_id)
    if curriculum is None:
        return {"gyms": [], "badges": [], "championship": None}

    gyms: list[m.GymDefinition] = []
    for gid in curriculum.gym_ids:
        definition = await repo.get_definition_for_user(db, user_id, gid)
        if definition and definition[0] == "gym":
            gyms.append(m.GymDefinition.model_validate(definition[1]))

    situations: dict[str, m.Situation] = {}
    assessments: dict[str, m.Assessment] = {}
    badges: dict[str, m.BadgeDefinition] = {}
    for gym in gyms:
        for sid in gym.situation_ids:
            definition = await repo.get_definition_for_user(db, user_id, sid)
            if definition and definition[0] == "situation":
                sit = m.Situation.model_validate(definition[1])
                situations[sid] = sit
                asmt_def = await repo.get_definition_for_user(
                    db, user_id, sit.assessment_id
                )
                if asmt_def and asmt_def[0] == "assessment":
                    assessments[sit.assessment_id] = m.Assessment.model_validate(
                        asmt_def[1]
                    )
        badge_def = await repo.get_definition_for_user(db, user_id, gym.badge_id)
        if badge_def and badge_def[0] == "badge":
            badges[gym.badge_id] = m.BadgeDefinition.model_validate(badge_def[1])

    progress = await repo.list_gym_progress(db, user_id)
    badge_awards = await repo.list_badges(db, user_id)
    championship = await repo.get_championship(db, user_id)

    championship_situation: m.Situation | None = None
    championship_assessment: m.Assessment | None = None
    if championship is not None and championship.challenge_situation_id:
        sit_def = await repo.get_definition_for_user(
            db, user_id, championship.challenge_situation_id
        )
        if sit_def and sit_def[0] == "situation":
            championship_situation = m.Situation.model_validate(sit_def[1])
        if championship.assessment_id:
            asmt_def = await repo.get_definition_for_user(
                db, user_id, championship.assessment_id
            )
            if asmt_def and asmt_def[0] == "assessment":
                championship_assessment = m.Assessment.model_validate(asmt_def[1])

    result = build_gyms_view(
        gyms,
        situations,
        assessments,
        badges,
        progress,
        badge_awards,
        championship,
        championship_situation,
        championship_assessment,
    )
    result["curriculum_id"] = curriculum.id
    return result


# ---------------------------------------------------------------------------
# Teacher turn
# ---------------------------------------------------------------------------


@router.post("/teacher/turn")
async def teacher_turn(
    body: TeacherTurnBody,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Run one Teacher turn through the LangGraph workflow."""
    result = await run_event(
        SessionLocal,
        {
            "event": "teacher_turn",
            "user_id": user_id,
            "session_id": body.session_id,
            "learner_message": body.message,
            "language": body.language,
            "stage": body.stage,
            "module_id": body.module_id,
            "subtopic_id": body.subtopic_id,
            "learning_objective_id": body.learning_objective_id,
            "gym_id": body.gym_id,
            "situation_id": body.situation_id,
            "assessment_id": body.assessment_id,
            "assessment_active": body.assessment_active,
            "allowed_tool_ids": body.allowed_tool_ids,
        },
        thread_id=f"teacher-{user_id}-{body.session_id}",
    )
    if result.get("kind") == "error":
        raise HTTPException(status_code=502, detail=result.get("error"))
    if body.stage in ("academy", "gym") and result.get("text"):
        # Preserve the original for speech while showing readable Latin text.
        result["display_text"] = _transliterate(result.get("display_text") or result["text"])
    return result


# ---------------------------------------------------------------------------
# Lesson generation
# ---------------------------------------------------------------------------


class LessonBody(BaseModel):
    module_id: str | None = None
    module_name: str | None = None
    language: str = "English"
    # Used only when a language-learning accessibility request should rebuild
    # the main lesson board instead of opening a normal doubt reply.
    adaptation: str | None = None


@router.post("/lesson")
async def generate_lesson(
    body: LessonBody,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generate a live lesson for the learner's current module."""
    teacher = Teacher()
    try:
        draft = await teacher.generate_lesson(
            db,
            user_id=user_id,
            module_id=body.module_id,
            module_name=body.module_name,
            language=body.language,
            adaptation=body.adaptation,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Lesson generation failed: {exc}") from exc
    return {
        "title": draft.title,
        "module_tag": draft.module_tag,
        "segments": [
            {
                "sage": seg.sage,
                "blocks": [
                    {
                        **b.model_dump(mode="json"),
                        # Models occasionally omit a phrase's romanization.
                        # Never return native script alone to a beginner.
                        "roman": (
                            b.roman
                            or _transliterate(b.kn or b.text or "")
                            if b.kind == "phrase"
                            else b.roman
                        ),
                    }
                    for b in seg.blocks
                ],
            }
            for seg in draft.segments
        ],
    }


# ---------------------------------------------------------------------------
# Module test generation (domain-aware, per-module)
# ---------------------------------------------------------------------------


class ModuleTestBody(BaseModel):
    module_id: str | None = None
    module_name: str | None = None
    language: str = "English"


@router.post("/module-test")
async def generate_module_test(
    body: ModuleTestBody,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Generate a module test for the learner's current module.

    Questions are specific to the module's topic and use the tool that fits the
    domain (code editor, numeric/equation, spoken answer, conversational choice).
    """
    teacher = Teacher()
    try:
        draft = await teacher.generate_module_test(
            db,
            user_id=user_id,
            module_id=body.module_id,
            module_name=body.module_name,
            language=body.language,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502, detail=f"Module test generation failed: {exc}"
        ) from exc
    # Guarantee romanization for language tests: if the model omitted
    # option_romans, transliterate the native-script options so a beginner can
    # always read them.
    questions: list[dict[str, Any]] = []
    for q in draft.questions:
        data = q.model_dump(mode="json")
        if data.get("kind") == "choice" and data.get("options"):
            romans = data.get("option_romans") or []
            if len(romans) != len(data["options"]):
                data["option_romans"] = [
                    _transliterate(str(opt)) for opt in data["options"]
                ]
        questions.append(data)
    return {
        "title": draft.title,
        "module_tag": draft.module_tag,
        "questions": questions,
    }


# ---------------------------------------------------------------------------
# Assessment attempts
# ---------------------------------------------------------------------------


@router.post("/attempts")
async def create_attempt(
    body: AttemptCreateBody,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    attempt = m.AssessmentAttempt(
        user_id=user_id,
        assessment_id=body.assessment_id,
        stage=body.stage,  # type: ignore[arg-type]
        gym_id=body.gym_id,
        situation_id=body.situation_id,
        status="in_progress",
    )
    await repo.save_attempt(db, attempt)
    await db.commit()
    return {"attempt_id": attempt.id, "status": attempt.status}


@router.post("/attempts/{attempt_id}/submit")
async def submit_attempt(
    attempt_id: str,
    body: AttemptSubmitBody,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Save answers, mark submitted, then evaluate + progress via the graph."""
    attempt = await repo.get_attempt(db, attempt_id)
    if attempt is None or attempt.user_id != user_id:
        raise HTTPException(status_code=404, detail="Attempt not found.")
    if attempt.status == "evaluated":
        raise HTTPException(status_code=409, detail="Attempt already evaluated.")

    attempt.answers = [
        m.AnswerRecord(
            assessment_item_id=a.assessment_item_id,
            response_type=a.response_type,
            text_response=a.text_response,
            structured_response=a.structured_response,
            artifact_ref=a.artifact_ref,
            hints_used=a.hints_used,
            time_taken_seconds=a.time_taken_seconds,
        )
        for a in body.answers
    ]
    attempt.hints_used = body.hints_used
    attempt.retries = body.retries
    attempt.status = "submitted"
    await repo.save_attempt(db, attempt)
    await db.commit()

    result = await run_event(
        SessionLocal,
        {
            "event": "assessment_submitted",
            "user_id": user_id,
            "attempt_id": attempt_id,
            "assessment_id": attempt.assessment_id,
            "stage": attempt.stage,
        },
        thread_id=f"eval-{attempt_id}",
    )
    if result.get("kind") == "error":
        raise HTTPException(status_code=502, detail=result.get("error"))
    return result


@router.get("/attempts/{attempt_id}/scorecard")
async def get_scorecard(
    attempt_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    attempt = await repo.get_attempt(db, attempt_id)
    if attempt is None or attempt.user_id != user_id:
        raise HTTPException(status_code=404, detail="Attempt not found.")
    if not attempt.scorecard_id:
        raise HTTPException(status_code=404, detail="No scorecard yet.")
    scorecard = await repo.get_scorecard(db, attempt.scorecard_id)
    return {"scorecard": scorecard.model_dump(mode="json") if scorecard else None}


# ---------------------------------------------------------------------------
# Progress / gyms / championship
# ---------------------------------------------------------------------------


@router.get("/progress")
async def get_progress(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    gyms = await repo.list_gym_progress(db, user_id)
    badges = await repo.list_badges(db, user_id)
    mastery = await repo.list_mastery(db, user_id)
    championship = await repo.get_championship(db, user_id)
    return {
        "gyms": [g.model_dump(mode="json") for g in gyms],
        "badges": [b.model_dump(mode="json") for b in badges],
        "mastery": [mp.model_dump(mode="json") for mp in mastery],
        "championship": championship.model_dump(mode="json") if championship else None,
    }


@router.get("/championship/report")
async def championship_report(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    championship = await repo.get_championship(db, user_id)
    if championship is None:
        raise HTTPException(status_code=404, detail="No championship record.")
    svc = ProgressionService()
    comparison = await svc.compare_baseline_and_championship(db, user_id)
    return {
        "championship": championship.model_dump(mode="json"),
        "comparison": comparison,
    }


# ---------------------------------------------------------------------------
# Voice (Saaras v4 STT + Bulbul v4 Flash TTS)
# ---------------------------------------------------------------------------


class TTSBody(BaseModel):
    text: str
    language_code: str | None = None
    speaker: str | None = None


@router.post("/voice/transcribe")
async def voice_transcribe(
    file: UploadFile = File(...),
    language_code: str | None = None,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Transcribe uploaded learner audio with Saaras v4."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    svc = get_voice_service()
    try:
        result = svc.transcribe(
            audio_bytes,
            language_code=language_code,
            filename=file.filename or "audio.wav",
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Transcription failed: {exc}") from exc
    return result


@router.post("/voice/dictate")
async def voice_dictate(
    file: UploadFile = File(...),
    language_code: str | None = None,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Transcribe + clean up a short recording with Sarvam Dictate."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    svc = get_voice_service()
    try:
        return svc.dictate(
            audio_bytes,
            language_code=language_code,
            filename=file.filename or "audio.wav",
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Dictation failed: {exc}") from exc


@router.post("/voice/speak")
async def voice_speak(
    body: TTSBody,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Synthesize Sage's reply with Bulbul v4 Flash; returns an audio_ref."""
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Empty text.")
    svc = get_voice_service()
    try:
        result = svc.synthesize(
            body.text,
            language_code=body.language_code,
            speaker=body.speaker,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Synthesis failed: {exc}") from exc
    return {"audio_ref": result["audio_ref"], "request_id": result["request_id"]}


@router.get("/voice/audio/{artifact_id}")
async def voice_audio(artifact_id: str) -> Response:
    """Serve a generated audio artifact by id."""
    svc = get_voice_service()
    path = svc.artifact_path(f"audio/{artifact_id}")
    if path is None:
        raise HTTPException(status_code=404, detail="Audio not found.")
    return Response(content=path.read_bytes(), media_type="audio/wav")


# ---------------------------------------------------------------------------
# Streaming voice (Bulbul WebSocket → browser WebSocket)
# ---------------------------------------------------------------------------


@router.websocket("/voice/listen")
async def voice_listen(websocket: WebSocket) -> None:
    """Relay microphone PCM and incremental transcripts without exposing the API key."""
    import base64

    from sarvamai import AsyncSarvamAI
    from sarvamai.types import RealtimeAudioInput, RealtimeEnd
    from app.services.auth_service import AuthError

    settings = get_settings()
    origin = websocket.headers.get("origin")
    if origin and origin not in settings.frontend_origins:
        await websocket.close(code=1008)
        return
    if settings.auth_enabled:
        token = websocket.cookies.get(settings.auth_cookie_name)
        try:
            if not token:
                raise AuthError("Missing session")
            get_auth_service().verify_token(token)
        except AuthError:
            await websocket.close(code=1008)
            return
    await websocket.accept()
    if not settings.has_sarvam_key:
        await websocket.send_json({"event": "error", "message": "Voice service is not configured."})
        await websocket.close()
        return
    try:
        start = await asyncio.wait_for(websocket.receive_json(), timeout=10)
        language = start.get("language_code") or "auto"
        if language not in {"auto", "en-IN", "hi-IN", "kn-IN", "ta-IN", "te-IN", "ml-IN", "mr-IN", "bn-IN", "gu-IN"}:
            language = "auto"
        assert settings.sarvam_api_key is not None
        client = AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key.get_secret_value())
        async with client.speech_to_text_realtime_streaming.connect(
            language_code=language, model="saaras:v4", stream_type="fast",
            encoding="linear16", sample_rate="16000", endpointing="vad",
            silence_duration_ms="1000",
        ) as upstream:
            async def forward_audio() -> None:
                while True:
                    frame = await websocket.receive()
                    if frame["type"] == "websocket.disconnect":
                        return
                    if frame.get("bytes"):
                        audio = base64.b64encode(frame["bytes"]).decode("ascii")
                        await upstream.send_realtime_audio_input(RealtimeAudioInput(audio=audio))
                    elif frame.get("text") == "stop":
                        await upstream.send_realtime_end(RealtimeEnd())
                        # Keep watching for client disconnect while the final
                        # transcript is being produced.

            async def forward_transcripts() -> None:
                async for event in upstream:
                    if isinstance(event, bytes):
                        continue
                    data = event if isinstance(event, dict) else event.model_dump(exclude_none=True)
                    kind = data.get("event")
                    if kind in ("session.begin", "transcript.partial", "transcript.final", "vad.speech_end", "error", "session.end"):
                        await websocket.send_json(data)
                    if kind in ("transcript.final", "session.end") or (kind == "error" and data.get("is_fatal")):
                        break
            sender = asyncio.create_task(forward_audio())
            receiver = asyncio.create_task(forward_transcripts())
            try:
                done, _ = await asyncio.wait({sender, receiver}, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    task.result()
            finally:
                sender.cancel()
                receiver.cancel()
                await asyncio.gather(sender, receiver, return_exceptions=True)
    except (WebSocketDisconnect, asyncio.CancelledError):
        pass
    except Exception:
        logger.exception("voice_listen_failed")
        try:
            await websocket.send_json({"event": "error", "message": "Live transcription is unavailable."})
        except Exception:
            pass
    finally:
        try:
            await websocket.close()
        except Exception:
            pass


@router.websocket("/voice/stream")
async def voice_stream(websocket: WebSocket) -> None:
    """Stream Sage's speech to the browser as PCM chunks.

    Protocol (JSON text frames):
      client → {"type": "start", "text": "...", "language_code": "en-IN"}
      client → {"type": "text", "text": "..."}   (optional incremental text)
      client → {"type": "end"}                   (flush remaining text)
      server → {"type": "audio", "data": "<base64 pcm>", "content_type": "audio/pcm"}
      server → {"type": "done", "chunks": n, "first_chunk_ms": ms, "total_ms": ms}
      server → {"type": "error", "message": "..."}

    The Sarvam API key stays on the server. On failure the server sends an
    ``error`` frame so the client can fall back to complete-file TTS.
    """
    await websocket.accept()
    settings = get_settings()
    if not settings.tts_stream_enabled:
        await websocket.send_json(
            {"type": "error", "message": "Streaming TTS is disabled."}
        )
        await websocket.close()
        return

    text_queue: asyncio.Queue[str | None] = asyncio.Queue()
    language_code: str | None = None
    speaker: str | None = None

    async def text_iter() -> AsyncIterator[str]:
        while True:
            item = await text_queue.get()
            if item is None:
                return
            yield item

    async def pump() -> None:
        """Forward Bulbul audio chunks to the browser as they arrive."""
        try:
            async for event in get_tts_stream_service().stream(
                text_iter(), language_code=language_code, speaker=speaker
            ):
                await websocket.send_json(event)
        except Exception as exc:  # noqa: BLE001
            logger.warning("voice_stream_failed error=%s", exc)
            try:
                await websocket.send_json(
                    {"type": "error", "message": f"Streaming TTS failed: {exc}"}
                )
            except Exception:  # noqa: BLE001
                pass

    pump_task: asyncio.Task | None = None
    try:
        while True:
            message = await websocket.receive_json()
            mtype = message.get("type")
            if mtype == "start":
                language_code = message.get("language_code")
                speaker = message.get("speaker")
                text = (message.get("text") or "").strip()
                pump_task = asyncio.create_task(pump())
                if text:
                    await text_queue.put(text)
                if message.get("end", True):
                    await text_queue.put(None)
            elif mtype == "text":
                text = (message.get("text") or "").strip()
                if text:
                    await text_queue.put(text)
            elif mtype == "end":
                await text_queue.put(None)
            elif mtype == "cancel":
                break
    except WebSocketDisconnect:
        logger.info("voice_stream_client_disconnected")
    except Exception as exc:  # noqa: BLE001
        logger.warning("voice_stream_receive_failed error=%s", exc)
    finally:
        if pump_task is not None:
            pump_task.cancel()
            await asyncio.gather(pump_task, return_exceptions=True)
        try:
            await websocket.close()
        except Exception:  # noqa: BLE001
            pass


# ---------------------------------------------------------------------------
# Lesson notes (Sarvam Dictate)
# ---------------------------------------------------------------------------


class LessonNoteBody(BaseModel):
    session_id: str
    module_id: str | None = None
    module_name: str | None = None
    lesson_title: str | None = None
    # The full lesson conversation: Sage's lines + the learner's questions.
    transcript: list[dict[str, Any]] = Field(default_factory=list)
    language_code: str | None = None


@router.post("/lesson/notes")
async def lesson_notes(
    body: LessonNoteBody,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Save the full lesson conversation as study notes.

    The transcript (Sage's lines + the learner's questions and dictated notes)
    is rendered to readable text and persisted so it survives a refresh.
    """
    lines: list[str] = []
    for entry in body.transcript:
        role = str(entry.get("role", "sage")).strip().lower()
        text = str(entry.get("text", "")).strip()
        if not text:
            continue
        speaker = "Sage" if role in ("sage", "teacher", "assistant") else "Learner"
        lines.append(f"{speaker}: {text}")
    if not lines:
        raise HTTPException(status_code=400, detail="Empty transcript.")

    notes = "\n".join(lines)

    # Persist the notes as a learning event so they survive a refresh.
    await repo.save_learning_event(
        db,
        m.LearningEvent(
            user_id=user_id,
            event_type="module_completed",
            module_id=body.module_id,
            details={
                "kind": "lesson_notes",
                "session_id": body.session_id,
                "module_name": body.module_name,
                "lesson_title": body.lesson_title,
                "notes": notes,
            },
        ),
    )
    await db.commit()
    return {
        "notes": notes,
        "session_id": body.session_id,
        "module_id": body.module_id,
        "lesson_title": body.lesson_title,
    }

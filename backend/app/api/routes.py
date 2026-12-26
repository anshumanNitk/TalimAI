"""FastAPI routes connecting the frontend to the backend agents.

All routes resolve the learner from trusted context (``get_current_user_id``),
never from a model-chosen id. Sarvam credentials stay on the server.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id
from app.agents.teacher import Teacher
from app.db.session import SessionLocal, get_db
from app.graph.workflow import run_event
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.api_requests import OnboardingProfileRequest
from app.services.progression_service import ProgressionService
from app.services.voice_service import VoiceService, get_voice_service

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
    return result


# ---------------------------------------------------------------------------
# Lesson generation
# ---------------------------------------------------------------------------


class LessonBody(BaseModel):
    module_id: str | None = None
    module_name: str | None = None
    language: str = "English"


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
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Lesson generation failed: {exc}") from exc
    return {
        "title": draft.title,
        "module_tag": draft.module_tag,
        "segments": [
            {
                "sage": seg.sage,
                "blocks": [b.model_dump(mode="json") for b in seg.blocks],
            }
            for seg in draft.segments
        ],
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

"""Repositories for learner memory.

All database access goes through these typed functions; agents never write SQL.
Each function takes an ``AsyncSession`` and returns Pydantic models or ``None``.
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import orm_models as orm
from app.schemas import memory as m


# ---------------------------------------------------------------------------
# Users / profile / original problem
# ---------------------------------------------------------------------------


async def ensure_user(session: AsyncSession, user_id: str) -> None:
    if await session.get(orm.User, user_id) is None:
        session.add(orm.User(id=user_id))
        await session.flush()


# ---------------------------------------------------------------------------
# Authentication (users)
# ---------------------------------------------------------------------------


async def get_user_by_email(session: AsyncSession, email: str) -> orm.User | None:
    stmt = select(orm.User).where(orm.User.email == email.lower())
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_user(session: AsyncSession, user_id: str) -> orm.User | None:
    return await session.get(orm.User, user_id)


async def create_user(
    session: AsyncSession, *, email: str, password_hash: str
) -> orm.User:
    user = orm.User(
        id=str(__import__("uuid").uuid4()),
        email=email.lower(),
        password_hash=password_hash,
    )
    session.add(user)
    await session.flush()
    return user


async def save_user_profile(session: AsyncSession, persona: m.UserPersona) -> m.UserPersona:
    await ensure_user(session, persona.user_id)
    row = await session.get(orm.LearnerProfile, persona.user_id)
    data = persona.model_dump(mode="json")
    if row is None:
        row = orm.LearnerProfile(user_id=persona.user_id, persona=data)
        session.add(row)
    else:
        row.persona = data
    await session.flush()
    return persona


async def get_user_profile(session: AsyncSession, user_id: str) -> m.UserPersona | None:
    row = await session.get(orm.LearnerProfile, user_id)
    if row is None or not row.persona:
        return None
    return m.UserPersona.model_validate(row.persona)


async def save_original_problem(
    session: AsyncSession, problem: m.OriginalProblem
) -> m.OriginalProblem:
    await ensure_user(session, problem.user_id)
    row = await session.get(orm.LearnerProfile, problem.user_id)
    data = problem.model_dump(mode="json")
    if row is None:
        row = orm.LearnerProfile(user_id=problem.user_id, persona={}, original_problem=data)
        session.add(row)
    else:
        row.original_problem = data
    await session.flush()
    return problem


async def get_original_problem(
    session: AsyncSession, user_id: str
) -> m.OriginalProblem | None:
    row = await session.get(orm.LearnerProfile, user_id)
    if row is None or not row.original_problem:
        return None
    return m.OriginalProblem.model_validate(row.original_problem)


# ---------------------------------------------------------------------------
# Teacher config
# ---------------------------------------------------------------------------


async def save_teacher_config(session: AsyncSession, teacher: m.TeacherMemory) -> None:
    # TeacherMemory has no user_id; caller supplies the owning user via session.
    raise NotImplementedError("use save_teacher_config_for_user")


async def save_teacher_config_for_user(
    session: AsyncSession, user_id: str, teacher: m.TeacherMemory
) -> m.TeacherMemory:
    await ensure_user(session, user_id)
    row = await session.get(orm.TeacherConfig, user_id)
    data = teacher.model_dump(mode="json")
    if row is None:
        row = orm.TeacherConfig(user_id=user_id, config=data)
        session.add(row)
    else:
        row.config = data
    await session.flush()
    return teacher


async def get_teacher_config(session: AsyncSession, user_id: str) -> m.TeacherMemory | None:
    row = await session.get(orm.TeacherConfig, user_id)
    if row is None or not row.config:
        return None
    return m.TeacherMemory.model_validate(row.config)


# ---------------------------------------------------------------------------
# Curriculum
# ---------------------------------------------------------------------------


async def save_curriculum(
    session: AsyncSession, user_id: str, curriculum: m.Curriculum
) -> m.Curriculum:
    await ensure_user(session, user_id)
    row = await session.get(orm.CurriculumRow, curriculum.id)
    data = curriculum.model_dump(mode="json")
    if row is None:
        row = orm.CurriculumRow(
            id=curriculum.id,
            user_id=user_id,
            domain=curriculum.domain,
            topic=curriculum.topic,
            goal=curriculum.goal,
            data=data,
        )
        session.add(row)
    else:
        row.data = data
        row.domain = curriculum.domain
        row.topic = curriculum.topic
        row.goal = curriculum.goal
    await session.flush()
    return curriculum


async def get_curriculum(session: AsyncSession, curriculum_id: str) -> m.Curriculum | None:
    row = await session.get(orm.CurriculumRow, curriculum_id)
    if row is None:
        return None
    return m.Curriculum.model_validate(row.data)


async def get_curriculum_for_user(
    session: AsyncSession, user_id: str, curriculum_id: str
) -> m.Curriculum | None:
    """Return a curriculum only if it belongs to ``user_id``."""
    row = await session.get(orm.CurriculumRow, curriculum_id)
    if row is None or row.user_id != user_id:
        return None
    return m.Curriculum.model_validate(row.data)


async def get_latest_curriculum_for_user(
    session: AsyncSession, user_id: str
) -> m.Curriculum | None:
    stmt = (
        select(orm.CurriculumRow)
        .where(orm.CurriculumRow.user_id == user_id)
        .order_by(orm.CurriculumRow.created_at.desc())
        .limit(1)
    )
    row = (await session.execute(stmt)).scalar_one_or_none()
    return m.Curriculum.model_validate(row.data) if row else None


# ---------------------------------------------------------------------------
# Learning definitions (assessments, gyms, situations, badges)
# ---------------------------------------------------------------------------


async def save_definition(
    session: AsyncSession, user_id: str, kind: str, obj: m.AppModel
) -> None:
    await ensure_user(session, user_id)
    row = await session.get(orm.LearningDefinition, obj.id)
    data = obj.model_dump(mode="json")
    if row is None:
        row = orm.LearningDefinition(id=obj.id, user_id=user_id, kind=kind, data=data)
        session.add(row)
    else:
        row.data = data
        row.kind = kind
    await session.flush()


async def get_definition(
    session: AsyncSession, definition_id: str
) -> tuple[str, dict] | None:
    row = await session.get(orm.LearningDefinition, definition_id)
    if row is None:
        return None
    return row.kind, row.data


async def list_definitions(
    session: AsyncSession, user_id: str, kind: str
) -> list[dict]:
    """Return all saved definitions of ``kind`` owned by ``user_id``."""
    stmt = select(orm.LearningDefinition).where(
        orm.LearningDefinition.user_id == user_id,
        orm.LearningDefinition.kind == kind,
    )
    rows = (await session.execute(stmt)).scalars().all()
    return [r.data for r in rows]


async def get_definition_for_user(
    session: AsyncSession, user_id: str, definition_id: str
) -> tuple[str, dict] | None:
    """Return a definition only if it belongs to ``user_id``."""
    row = await session.get(orm.LearningDefinition, definition_id)
    if row is None or row.user_id != user_id:
        return None
    return row.kind, row.data


# ---------------------------------------------------------------------------
# Attempts and scorecards
# ---------------------------------------------------------------------------


async def save_attempt(
    session: AsyncSession, attempt: m.AssessmentAttempt
) -> m.AssessmentAttempt:
    await ensure_user(session, attempt.user_id)
    row = await session.get(orm.AssessmentAttemptRow, attempt.id)
    data = attempt.model_dump(mode="json")
    if row is None:
        row = orm.AssessmentAttemptRow(
            id=attempt.id,
            user_id=attempt.user_id,
            assessment_id=attempt.assessment_id,
            stage=attempt.stage,
            gym_id=attempt.gym_id,
            situation_id=attempt.situation_id,
            status=attempt.status,
            data=data,
        )
        session.add(row)
    else:
        row.status = attempt.status
        row.data = data
    await session.flush()
    return attempt


async def get_attempt(
    session: AsyncSession, attempt_id: str
) -> m.AssessmentAttempt | None:
    row = await session.get(orm.AssessmentAttemptRow, attempt_id)
    return m.AssessmentAttempt.model_validate(row.data) if row else None


async def save_scorecard(
    session: AsyncSession, user_id: str, scorecard: m.ScoreCard
) -> m.ScoreCard:
    await ensure_user(session, user_id)
    row = await session.get(orm.ScoreCardRow, scorecard.id)
    data = scorecard.model_dump(mode="json")
    if row is None:
        row = orm.ScoreCardRow(
            id=scorecard.id,
            user_id=user_id,
            attempt_id=scorecard.attempt_id,
            assessment_id=scorecard.assessment_id,
            data=data,
        )
        session.add(row)
    else:
        row.data = data
    await session.flush()
    return scorecard


async def get_scorecard(session: AsyncSession, scorecard_id: str) -> m.ScoreCard | None:
    row = await session.get(orm.ScoreCardRow, scorecard_id)
    return m.ScoreCard.model_validate(row.data) if row else None


# ---------------------------------------------------------------------------
# Mastery / misconceptions
# ---------------------------------------------------------------------------


async def upsert_mastery(
    session: AsyncSession, progress: m.MasteryProgress
) -> m.MasteryProgress:
    await ensure_user(session, progress.user_id)
    stmt = select(orm.MasteryProgressRow).where(
        orm.MasteryProgressRow.user_id == progress.user_id,
        orm.MasteryProgressRow.learning_objective_id == progress.learning_objective_id,
    )
    row = (await session.execute(stmt)).scalar_one_or_none()
    data = progress.model_dump(mode="json")
    if row is None:
        row = orm.MasteryProgressRow(
            id=progress.id,
            user_id=progress.user_id,
            learning_objective_id=progress.learning_objective_id,
            subtopic_id=progress.subtopic_id,
            data=data,
        )
        session.add(row)
    else:
        row.data = data
        row.subtopic_id = progress.subtopic_id
    await session.flush()
    return progress


async def list_mastery(session: AsyncSession, user_id: str) -> list[m.MasteryProgress]:
    stmt = select(orm.MasteryProgressRow).where(orm.MasteryProgressRow.user_id == user_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [m.MasteryProgress.model_validate(r.data) for r in rows]


async def save_misconception(
    session: AsyncSession, misconception: m.Misconception
) -> m.Misconception:
    await ensure_user(session, misconception.user_id)
    row = await session.get(orm.MisconceptionRow, misconception.id)
    data = misconception.model_dump(mode="json")
    if row is None:
        row = orm.MisconceptionRow(
            id=misconception.id, user_id=misconception.user_id, data=data
        )
        session.add(row)
    else:
        row.data = data
    await session.flush()
    return misconception


async def list_misconceptions(
    session: AsyncSession, user_id: str
) -> list[m.Misconception]:
    stmt = select(orm.MisconceptionRow).where(orm.MisconceptionRow.user_id == user_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [m.Misconception.model_validate(r.data) for r in rows]


# ---------------------------------------------------------------------------
# Gym progress / badges / championship
# ---------------------------------------------------------------------------


async def upsert_gym_progress(
    session: AsyncSession, progress: m.GymProgress
) -> m.GymProgress:
    await ensure_user(session, progress.user_id)
    stmt = select(orm.GymProgressRow).where(
        orm.GymProgressRow.user_id == progress.user_id,
        orm.GymProgressRow.gym_id == progress.gym_id,
    )
    row = (await session.execute(stmt)).scalar_one_or_none()
    data = progress.model_dump(mode="json")
    if row is None:
        row = orm.GymProgressRow(
            id=progress.id,
            user_id=progress.user_id,
            gym_id=progress.gym_id,
            status=progress.status,
            data=data,
        )
        session.add(row)
    else:
        row.status = progress.status
        row.data = data
    await session.flush()
    return progress


async def get_gym_progress(
    session: AsyncSession, user_id: str, gym_id: str
) -> m.GymProgress | None:
    stmt = select(orm.GymProgressRow).where(
        orm.GymProgressRow.user_id == user_id,
        orm.GymProgressRow.gym_id == gym_id,
    )
    row = (await session.execute(stmt)).scalar_one_or_none()
    return m.GymProgress.model_validate(row.data) if row else None


async def list_gym_progress(session: AsyncSession, user_id: str) -> list[m.GymProgress]:
    stmt = select(orm.GymProgressRow).where(orm.GymProgressRow.user_id == user_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [m.GymProgress.model_validate(r.data) for r in rows]


async def award_badge(session: AsyncSession, award: m.BadgeAward) -> m.BadgeAward:
    """Insert a badge award. Raises IntegrityError on duplicate (user, gym)."""
    await ensure_user(session, award.user_id)
    row = orm.BadgeAwardRow(
        id=award.id,
        user_id=award.user_id,
        badge_id=award.badge_id,
        gym_id=award.gym_id,
        scorecard_id=award.scorecard_id,
        data=award.model_dump(mode="json"),
    )
    session.add(row)
    await session.flush()
    return award


async def list_badges(session: AsyncSession, user_id: str) -> list[m.BadgeAward]:
    stmt = select(orm.BadgeAwardRow).where(orm.BadgeAwardRow.user_id == user_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [m.BadgeAward.model_validate(r.data) for r in rows]


async def save_championship(
    session: AsyncSession, championship: m.ChampionshipMemory
) -> m.ChampionshipMemory:
    await ensure_user(session, championship.user_id)
    row = await session.get(orm.ChampionshipRow, championship.user_id)
    data = championship.model_dump(mode="json")
    if row is None:
        row = orm.ChampionshipRow(user_id=championship.user_id, data=data)
        session.add(row)
    else:
        row.data = data
    await session.flush()
    return championship


async def get_championship(
    session: AsyncSession, user_id: str
) -> m.ChampionshipMemory | None:
    row = await session.get(orm.ChampionshipRow, user_id)
    return m.ChampionshipMemory.model_validate(row.data) if row else None


# ---------------------------------------------------------------------------
# Session state / learning history
# ---------------------------------------------------------------------------


async def save_state(session: AsyncSession, state: m.StateMemory) -> m.StateMemory:
    await ensure_user(session, state.user_id)
    row = await session.get(orm.SessionRow, state.session_id)
    data = state.model_dump(mode="json")
    if row is None:
        row = orm.SessionRow(
            session_id=state.session_id, user_id=state.user_id, data=data
        )
        session.add(row)
    else:
        row.data = data
    await session.flush()
    return state


async def get_state(session: AsyncSession, session_id: str) -> m.StateMemory | None:
    row = await session.get(orm.SessionRow, session_id)
    return m.StateMemory.model_validate(row.data) if row else None


async def save_conversation_message(
    session: AsyncSession, message: m.ConversationMessage
) -> m.ConversationMessage:
    await ensure_user(session, message.user_id)
    row = orm.LearningHistoryRow(
        id=message.id,
        user_id=message.user_id,
        session_id=message.session_id,
        kind="conversation_message",
        data=message.model_dump(mode="json"),
    )
    session.add(row)
    await session.flush()
    return message


async def get_history_item(session: AsyncSession, item_id: str) -> dict | None:
    row = await session.get(orm.LearningHistoryRow, item_id)
    return row.data if row else None


async def list_recent_messages(
    session: AsyncSession, user_id: str, session_id: str, limit: int = 10
) -> list[m.ConversationMessage]:
    """Return the most recent conversation messages for a session, oldest first."""
    stmt = (
        select(orm.LearningHistoryRow)
        .where(
            orm.LearningHistoryRow.user_id == user_id,
            orm.LearningHistoryRow.session_id == session_id,
            orm.LearningHistoryRow.kind == "conversation_message",
        )
        .order_by(orm.LearningHistoryRow.created_at.desc())
        .limit(limit)
    )
    rows = (await session.execute(stmt)).scalars().all()
    messages = [m.ConversationMessage.model_validate(r.data) for r in rows]
    messages.reverse()
    return messages


async def save_doubt(session: AsyncSession, doubt: m.Doubt) -> m.Doubt:
    await ensure_user(session, doubt.user_id)
    row = orm.LearningHistoryRow(
        id=doubt.id,
        user_id=doubt.user_id,
        session_id=None,
        kind="doubt",
        data=doubt.model_dump(mode="json"),
    )
    session.add(row)
    await session.flush()
    return doubt


async def save_learning_event(session: AsyncSession, event: m.LearningEvent) -> m.LearningEvent:
    await ensure_user(session, event.user_id)
    row = orm.LearningHistoryRow(
        id=event.id,
        user_id=event.user_id,
        session_id=None,
        kind="learning_event",
        data=event.model_dump(mode="json"),
    )
    session.add(row)
    await session.flush()
    return event


async def list_completed_module_ids(session: AsyncSession, user_id: str) -> set[str]:
    """Return explicit module completions, excluding lesson-note events."""
    stmt = select(orm.LearningHistoryRow.data).where(
        orm.LearningHistoryRow.user_id == user_id,
        orm.LearningHistoryRow.kind == "learning_event",
    )
    rows = (await session.execute(stmt)).scalars().all()
    return {
        data["module_id"]
        for data in rows
        if data.get("event_type") == "module_completed"
        and data.get("module_id")
        and (data.get("details") or {}).get("kind") != "lesson_notes"
    }

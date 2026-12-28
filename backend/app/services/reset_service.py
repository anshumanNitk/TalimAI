"""Database reset helpers.

Talim's demo mode keeps no learner data between page loads. These helpers wipe
learner memory so a refresh starts from a clean slate and one browser can never
see another browser's data.
"""

from __future__ import annotations

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import orm_models as orm

# Child tables first so foreign keys (enforced on SQLite) never block a delete.
_LEARNER_TABLES = (
    orm.ScoreCardRow,
    orm.AssessmentAttemptRow,
    orm.MasteryProgressRow,
    orm.MisconceptionRow,
    orm.GymProgressRow,
    orm.BadgeAwardRow,
    orm.ChampionshipRow,
    orm.LearningHistoryRow,
    orm.SessionRow,
    orm.LearningDefinition,
    orm.CurriculumRow,
    orm.TeacherConfig,
    orm.LearnerProfile,
)

# Plan records are safe to replace while keeping the learner's freshly saved
# onboarding profile and original problem intact.
_GENERATED_PLAN_TABLES = tuple(
    table for table in _LEARNER_TABLES if table is not orm.LearnerProfile
)


async def reset_all_data(session: AsyncSession) -> None:
    """Delete every learner row in the database (full demo reset)."""
    for table in _LEARNER_TABLES:
        await session.execute(delete(table))
    await session.execute(delete(orm.User))
    await session.flush()


async def reset_learner_data(session: AsyncSession, user_id: str) -> None:
    """Delete one learner's learning data but keep their user row.

    Used when a learner switches topic/domain in onboarding so the previous
    topic's curriculum, progress and conversation memory do not bleed into the
    new one.
    """
    for table in _LEARNER_TABLES:
        await session.execute(delete(table).where(table.user_id == user_id))
    await session.flush()


async def reset_generated_plan_data(session: AsyncSession, user_id: str) -> None:
    """Remove a learner's old generated plan before creating a replacement.

    The profile and original problem stay in place so the Learning Designer can
    immediately build a new plan from the just-completed onboarding answers.
    """
    for table in _GENERATED_PLAN_TABLES:
        await session.execute(delete(table).where(table.user_id == user_id))
    await session.flush()

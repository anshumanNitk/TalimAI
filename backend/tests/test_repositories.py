"""Step 3 checks: DB layer, repositories, constraints, transactions."""

import pytest
import pytest_asyncio
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.repositories import memory_repo as repo
from app.schemas import memory as m


@pytest_asyncio.fixture
async def session():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as s:
        yield s
    await engine.dispose()


@pytest.mark.asyncio
async def test_profile_roundtrip(session: AsyncSession):
    persona = m.UserPersona(
        user_id="u1",
        name="Asha",
        learning_domain="mathematics",
        learning_topic="quadratics",
        description="I want to read graphs",
    )
    await repo.save_user_profile(session, persona)
    await session.commit()

    loaded = await repo.get_user_profile(session, "u1")
    assert loaded is not None
    assert loaded.name == "Asha"
    assert loaded.description == "I want to read graphs"


@pytest.mark.asyncio
async def test_original_problem_roundtrip(session: AsyncSession):
    problem = m.OriginalProblem(
        user_id="u1",
        raw_description="I need to present to my team every Friday",
        domain="public_speaking",
        topic="presenting",
        desired_outcome="speak confidently",
    )
    await repo.save_original_problem(session, problem)
    await session.commit()

    loaded = await repo.get_original_problem(session, "u1")
    assert loaded is not None
    assert loaded.raw_description.startswith("I need to present")


@pytest.mark.asyncio
async def test_curriculum_nested_json_preserved(session: AsyncSession):
    obj = m.LearningObjective(description="Read a quadratic graph")
    sub = m.SubTopic(name="Graphs", description="d", learning_objectives=[obj])
    mod = m.Module(name="M1", description="d", order=1, subtopic_ids=[sub.id])
    cur = m.Curriculum(
        domain="mathematics",
        topic="quadratics",
        goal="read graphs",
        modules=[mod],
        subtopics=[sub],
    )
    await repo.save_curriculum(session, "u1", cur)
    await session.commit()

    loaded = await repo.get_curriculum(session, cur.id)
    assert loaded is not None
    assert loaded.subtopics[0].learning_objectives[0].description == "Read a quadratic graph"
    assert loaded.modules[0].subtopic_ids == [sub.id]


@pytest.mark.asyncio
async def test_attempt_and_scorecard(session: AsyncSession):
    attempt = m.AssessmentAttempt(
        user_id="u1", assessment_id="a1", stage="gym", gym_id="g1", situation_id="s1"
    )
    await repo.save_attempt(session, attempt)
    await session.commit()

    loaded = await repo.get_attempt(session, attempt.id)
    assert loaded is not None and loaded.stage == "gym"

    sc = m.ScoreCard(
        assessment_id="a1",
        attempt_id=attempt.id,
        total_score=8,
        max_score=10,
        percentage=80,
        verdict="pass",
    )
    await repo.save_scorecard(session, "u1", sc)
    await session.commit()
    assert (await repo.get_scorecard(session, sc.id)).verdict == "pass"


@pytest.mark.asyncio
async def test_duplicate_badge_award_blocked(session: AsyncSession):
    award = m.BadgeAward(
        user_id="u1", badge_id="b1", gym_id="g1", scorecard_id="sc1"
    )
    await repo.award_badge(session, award)
    await session.commit()

    dup = m.BadgeAward(user_id="u1", badge_id="b1", gym_id="g1", scorecard_id="sc2")
    with pytest.raises(IntegrityError):
        await repo.award_badge(session, dup)
        await session.commit()
    await session.rollback()

    badges = await repo.list_badges(session, "u1")
    assert len(badges) == 1


@pytest.mark.asyncio
async def test_transaction_rollback(session: AsyncSession):
    persona = m.UserPersona(
        user_id="u2",
        name="Rollback",
        learning_domain="coding",
        learning_topic="loops",
    )
    await repo.save_user_profile(session, persona)
    await session.rollback()

    assert await repo.get_user_profile(session, "u2") is None


@pytest.mark.asyncio
async def test_foreign_key_enforced(session: AsyncSession):
    # Attempt references a user that does not exist; ensure_user creates it,
    # so instead test that a raw orphan insert fails.
    from app.db import orm_models as orm

    session.add(
        orm.AssessmentAttemptRow(
            id="orphan",
            user_id="ghost",
            assessment_id="a1",
            stage="gym",
            status="in_progress",
            data={},
        )
    )
    with pytest.raises(IntegrityError):
        await session.commit()
    await session.rollback()


@pytest.mark.asyncio
async def test_state_and_history(session: AsyncSession):
    state = m.StateMemory(user_id="u1", session_id="sess1", current_stage="academy")
    await repo.save_state(session, state)
    await session.commit()
    loaded = await repo.get_state(session, "sess1")
    assert loaded is not None and loaded.current_stage == "academy"

    msg = m.ConversationMessage(
        user_id="u1", session_id="sess1", role="user", content="hi", learning_stage="academy"
    )
    await repo.save_conversation_message(session, msg)
    await session.commit()

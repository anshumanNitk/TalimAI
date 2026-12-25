"""Step 10 checks: deterministic progression and badge services."""

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.services.progression_service import ProgressionError, ProgressionService


@pytest_asyncio.fixture
async def session():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as s:
        yield s
    await engine.dispose()


async def _seed_world(session: AsyncSession):
    """Create a curriculum with 2 gyms (gym2 requires gym1) + championship."""
    badge1 = m.BadgeDefinition(name="Badge 1", description="d")
    badge2 = m.BadgeDefinition(name="Badge 2", description="d")
    gym1 = m.GymDefinition(
        title="Gym 1", description="d", order=1, badge_id=badge1.id
    )
    gym2 = m.GymDefinition(
        title="Gym 2",
        description="d",
        order=2,
        badge_id=badge2.id,
        prerequisite_gym_ids=[gym1.id],
    )
    curriculum = m.Curriculum(
        domain="mathematics",
        topic="quadratics",
        goal="g",
        gym_ids=[gym1.id, gym2.id],
    )
    championship = m.ChampionshipMemory(
        user_id="u1", original_problem_id="op1", unlocked=False
    )
    for obj in (badge1, badge2, gym1, gym2):
        kind = "badge" if isinstance(obj, m.BadgeDefinition) else "gym"
        await repo.save_definition(session, "u1", kind, obj)
    await repo.save_curriculum(session, "u1", curriculum)
    await repo.save_championship(session, championship)
    await session.commit()
    return gym1, gym2, curriculum, championship


async def _make_evaluated_attempt(
    session: AsyncSession,
    *,
    stage: str,
    verdict: str,
    gym_id: str | None = None,
    assessment_id: str = "a1",
    percentage: float = 80.0,
) -> m.AssessmentAttempt:
    attempt = m.AssessmentAttempt(
        user_id="u1",
        assessment_id=assessment_id,
        stage=stage,  # type: ignore[arg-type]
        gym_id=gym_id,
        status="evaluated",
    )
    scorecard = m.ScoreCard(
        assessment_id=assessment_id,
        attempt_id=attempt.id,
        total_score=percentage / 100 * 10,
        max_score=10,
        percentage=percentage,
        verdict=verdict,  # type: ignore[arg-type]
    )
    attempt.scorecard_id = scorecard.id
    attempt.passed = verdict == "pass"
    await repo.save_attempt(session, attempt)
    await repo.save_scorecard(session, "u1", scorecard)
    await session.commit()
    return attempt


@pytest.mark.asyncio
async def test_academy_pass_awards_no_gym_badge(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    attempt = await _make_evaluated_attempt(session, stage="academy", verdict="pass")
    svc = ProgressionService()
    result = await svc.on_attempt_evaluated(session, attempt.id)
    await session.commit()

    assert result["badge_awarded"] is False
    assert result["gym_cleared"] is False
    assert await repo.list_badges(session, "u1") == []


@pytest.mark.asyncio
async def test_failed_gym_does_not_unlock_next(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    attempt = await _make_evaluated_attempt(
        session, stage="gym", verdict="fail", gym_id=gym1.id
    )
    svc = ProgressionService()
    result = await svc.on_attempt_evaluated(session, attempt.id)
    await session.commit()

    assert result["gym_cleared"] is False
    assert result["badge_awarded"] is False
    assert result["unlocked_gyms"] == []
    assert await repo.list_badges(session, "u1") == []
    # gym2 remains locked
    p2 = await repo.get_gym_progress(session, "u1", gym2.id)
    assert p2 is None or p2.status == "locked"


@pytest.mark.asyncio
async def test_passed_gym_awards_one_badge_and_unlocks_next(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    attempt = await _make_evaluated_attempt(
        session, stage="gym", verdict="pass", gym_id=gym1.id
    )
    svc = ProgressionService()
    result = await svc.on_attempt_evaluated(session, attempt.id)
    await session.commit()

    assert result["gym_cleared"] is True
    assert result["badge_awarded"] is True
    badges = await repo.list_badges(session, "u1")
    assert len(badges) == 1
    assert badges[0].gym_id == gym1.id

    # gym2 unlocked because gym1 cleared
    p2 = await repo.get_gym_progress(session, "u1", gym2.id)
    assert p2 is not None and p2.status == "unlocked"
    assert gym2.id in result["unlocked_gyms"]


@pytest.mark.asyncio
async def test_repeated_submit_does_not_duplicate_badge(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    svc = ProgressionService()

    a1 = await _make_evaluated_attempt(
        session, stage="gym", verdict="pass", gym_id=gym1.id
    )
    await svc.on_attempt_evaluated(session, a1.id)
    await session.commit()

    a2 = await _make_evaluated_attempt(
        session, stage="gym", verdict="pass", gym_id=gym1.id
    )
    await svc.on_attempt_evaluated(session, a2.id)
    await session.commit()

    badges = await repo.list_badges(session, "u1")
    assert len(badges) == 1


@pytest.mark.asyncio
async def test_championship_requires_all_gyms_cleared(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    svc = ProgressionService()

    # Clear gym1 only -> championship still locked
    a1 = await _make_evaluated_attempt(
        session, stage="gym", verdict="pass", gym_id=gym1.id
    )
    r1 = await svc.on_attempt_evaluated(session, a1.id)
    await session.commit()
    assert r1["championship_unlocked"] is False
    champ = await repo.get_championship(session, "u1")
    assert champ.unlocked is False

    # Clear gym2 -> championship unlocks
    a2 = await _make_evaluated_attempt(
        session, stage="gym", verdict="pass", gym_id=gym2.id
    )
    r2 = await svc.on_attempt_evaluated(session, a2.id)
    await session.commit()
    assert r2["championship_unlocked"] is True
    champ = await repo.get_championship(session, "u1")
    assert champ.unlocked is True


@pytest.mark.asyncio
async def test_championship_completion_compares_baseline(session: AsyncSession):
    gym1, gym2, _, _ = await _seed_world(session)
    svc = ProgressionService()

    # Baseline attempt
    baseline = await _make_evaluated_attempt(
        session, stage="baseline", verdict="fail", percentage=40.0
    )
    await svc.on_attempt_evaluated(session, baseline.id)
    await session.commit()

    # Championship attempt
    final = await _make_evaluated_attempt(
        session, stage="championship", verdict="pass", percentage=85.0
    )
    result = await svc.on_attempt_evaluated(session, final.id)
    await session.commit()

    assert result["championship_completed"] is True
    champ = await repo.get_championship(session, "u1")
    assert champ.completed is True
    assert champ.final_attempt_id == final.id
    assert champ.comparison_summary["baseline_percentage"] == 40.0
    assert champ.comparison_summary["final_percentage"] == 85.0
    assert champ.comparison_summary["percentage_gain"] == 45.0


@pytest.mark.asyncio
async def test_unevaluated_attempt_rejected(session: AsyncSession):
    attempt = m.AssessmentAttempt(
        user_id="u1", assessment_id="a1", stage="gym", status="submitted"
    )
    await repo.save_attempt(session, attempt)
    await session.commit()
    svc = ProgressionService()
    with pytest.raises(ProgressionError):
        await svc.on_attempt_evaluated(session, attempt.id)

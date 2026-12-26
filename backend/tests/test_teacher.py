"""Step 8 checks: Teacher agent (unit + live scenarios)."""

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.teacher import Teacher, TeacherError
from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.agent_io import TeacherDraft, TeacherTurnInput


@pytest_asyncio.fixture
async def session():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as s:
        yield s
    await engine.dispose()


async def _seed(session: AsyncSession, domain: str = "mathematics") -> None:
    await repo.save_user_profile(
        session,
        m.UserPersona(
            user_id="u1",
            name="Asha",
            learning_domain=domain,
            learning_topic="quadratics",
            preferred_language="English",
        ),
    )
    await repo.save_teacher_config_for_user(
        session, "u1", m.TeacherMemory(name="Sage")
    )
    await repo.save_original_problem(
        session,
        m.OriginalProblem(
            user_id="u1",
            raw_description="I need to read graphs at work",
            domain=domain,
            topic="quadratics",
            desired_outcome="read graphs confidently",
        ),
    )
    await session.commit()


def _input(**overrides) -> TeacherTurnInput:
    base = dict(
        user_id="u1",
        session_id="s1",
        stage="academy",
        learner_message="Why does a positive a open upward?",
    )
    base.update(overrides)
    return TeacherTurnInput(**base)


# -- unit tests -----------------------------------------------------------


def test_build_response_no_tool():
    teacher = Teacher()
    draft = TeacherDraft(text="A positive a opens upward.")
    resp = teacher.build_response(_input(), draft, domain="mathematics")
    assert resp.ui_action is None
    assert resp.text.startswith("A positive")


def test_build_response_valid_tool():
    teacher = Teacher()
    draft = TeacherDraft(
        text="Watch the curve.",
        tool_id="lesson.graph",
        tool_action="open",
        tool_config={"a": 1, "b": 0, "c": -4, "editable": True},
        tool_reason="show the parabola",
    )
    resp = teacher.build_response(_input(), draft, domain="mathematics")
    assert resp.ui_action is not None
    assert resp.ui_action.tool_id == "lesson.graph"


def test_build_response_wrong_domain_tool_rejected():
    teacher = Teacher()
    draft = TeacherDraft(
        text="x",
        tool_id="lesson.code",
        tool_action="open",
        tool_config={"language": "python", "code": "print(1)"},
    )
    with pytest.raises(TeacherError):
        teacher.build_response(_input(), draft, domain="mathematics")


def test_build_response_tool_without_action_rejected():
    teacher = Teacher()
    draft = TeacherDraft(text="x", tool_id="lesson.graph")
    with pytest.raises(TeacherError):
        teacher.build_response(_input(), draft, domain="mathematics")


def test_build_response_assessment_policy_blocks_tool():
    teacher = Teacher()
    draft = TeacherDraft(
        text="x",
        tool_id="lesson.graph",
        tool_action="open",
        tool_config={"a": 1, "b": 0, "c": -4},
    )
    with pytest.raises(TeacherError):
        teacher.build_response(
            _input(assessment_active=True),
            draft,
            domain="mathematics",
            allowed_tool_ids={"lesson.solve"},
        )


# -- live tests -----------------------------------------------------------


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_normal_teaching_turn(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(learner_message="Why does a positive 'a' open upward?"),
    )
    await session.commit()
    assert resp.text
    # Conversation persisted (user + teacher).
    msgs = await repo.list_recent_messages(session, "u1", "s1")
    assert len(msgs) >= 2


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_doubt_turn(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(learner_message="I'm confused: what is a root of a quadratic?"),
    )
    await session.commit()
    assert resp.text


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_tool_selection_turn(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    # The model is non-deterministic; retry once if it answers without a tool.
    resp = None
    for _ in range(2):
        resp = await teacher.respond(
            session,
            _input(
                learner_message=(
                    "Show me how changing the coefficient 'a' flips the parabola. "
                    "I want to see the curve change."
                )
            ),
        )
        await session.commit()
        if resp.ui_action is not None:
            break
    assert resp is not None
    assert resp.ui_action is not None
    assert resp.ui_action.tool_id == "lesson.graph"


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_no_tool_turn(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(
            learner_message=(
                "In plain words, what does 'quadratic' mean? "
                "Just a short verbal explanation, no graph."
            )
        ),
    )
    await session.commit()
    assert resp.ui_action is None


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_academy_test_restrictions(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(
            stage="academy",
            assessment_active=True,
            learner_message="What is the answer to question 1?",
        ),
        allowed_tool_ids={"lesson.solve"},
    )
    await session.commit()
    assert resp.text
    # Must not leak an answer key; and any tool must be in the allowed set.
    if resp.ui_action is not None:
        assert resp.ui_action.tool_id in {"lesson.solve"}


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_gym_roleplay_turn(session: AsyncSession):
    await _seed(session, domain="language")
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(
            stage="gym",
            gym_id="g1",
            situation_id="sit1",
            learner_message="Namaskara! I want to buy rice.",
        ),
    )
    await session.commit()
    assert resp.text


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_scorecard_explanation_turn(session: AsyncSession):
    await _seed(session)
    teacher = Teacher()
    resp = await teacher.respond(
        session,
        _input(
            stage="academy",
            learner_message=(
                "I scored 6/10 on the test. Can you explain what I got wrong "
                "and what to do next?"
            ),
        ),
    )
    await session.commit()
    assert resp.text

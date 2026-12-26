"""Step 11 checks: LangGraph orchestration (routing, bounded loop, errors, resume)."""

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.graph.nodes import GraphNodes
from app.graph.state import MAX_TOOL_ITERATIONS
from app.graph.workflow import build_workflow, run_event
from app.repositories import memory_repo as repo
from app.schemas import memory as m


@pytest_asyncio.fixture
async def session_factory():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    yield maker
    await engine.dispose()


async def _seed_user(maker):
    async with maker() as s:
        await repo.save_user_profile(
            s,
            m.UserPersona(
                user_id="u1",
                name="Asha",
                learning_domain="mathematics",
                learning_topic="quadratics",
            ),
        )
        await repo.save_teacher_config_for_user(s, "u1", m.TeacherMemory(name="Sage"))
        await s.commit()


# -- routing ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_route_event_deterministic(session_factory):
    nodes = GraphNodes(session_factory)
    assert nodes.route_event({"event": "plan"}) == "learning_designer"
    assert nodes.route_event({"event": "teacher_turn"}) == "teacher"
    assert nodes.route_event({"event": "assessment_submitted"}) == "evaluator"
    assert nodes.route_event({"event": "unknown"}) == "finalize"


@pytest.mark.asyncio
async def test_missing_user_id_returns_error(session_factory):
    result = await run_event(session_factory, {"event": "teacher_turn"})
    assert result["kind"] == "error"
    assert "user_id" in result["error"]


# -- bounded tool loop -----------------------------------------------------


@pytest.mark.asyncio
async def test_bounded_tool_loop_stops(session_factory):
    """A teacher response with a ui_action loops at most MAX_TOOL_ITERATIONS."""
    nodes = GraphNodes(session_factory)

    # Stub teacher node to always request a tool.
    async def fake_teacher(state):
        return {
            "response": {
                "kind": "teacher_response",
                "text": "watch",
                "ui_action": {"tool_id": "lesson.graph", "action": "open"},
            }
        }

    nodes.teacher = fake_teacher  # type: ignore[assignment]
    app = build_workflow(session_factory, nodes=nodes)

    final = await app.ainvoke(
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s1",
            "stage": "academy",
            "learner_message": "show me",
        },
        config={"configurable": {"thread_id": "t1"}},
    )
    assert final["tool_iterations"] == MAX_TOOL_ITERATIONS
    assert final["response"]["kind"] == "teacher_response"


@pytest.mark.asyncio
async def test_no_tool_skips_loop(session_factory):
    nodes = GraphNodes(session_factory)

    async def fake_teacher(state):
        return {
            "response": {
                "kind": "teacher_response",
                "text": "plain answer",
                "ui_action": None,
            }
        }

    nodes.teacher = fake_teacher  # type: ignore[assignment]
    app = build_workflow(session_factory, nodes=nodes)
    final = await app.ainvoke(
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s1",
            "stage": "academy",
            "learner_message": "explain",
        },
        config={"configurable": {"thread_id": "t2"}},
    )
    assert final["tool_iterations"] == 0
    assert final["response"]["text"] == "plain answer"


# -- failed tool / agent handling -----------------------------------------


@pytest.mark.asyncio
async def test_teacher_error_is_surfaced(session_factory):
    nodes = GraphNodes(session_factory)

    async def failing_teacher(state):
        return {"error": "model unavailable"}

    nodes.teacher = failing_teacher  # type: ignore[assignment]
    app = build_workflow(session_factory, nodes=nodes)
    final = await app.ainvoke(
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s1",
            "stage": "academy",
            "learner_message": "hi",
        },
        config={"configurable": {"thread_id": "t3"}},
    )
    assert final["response"]["kind"] == "error"
    assert "model unavailable" in final["response"]["error"]


# -- resume a conversation thread -----------------------------------------


@pytest.mark.asyncio
async def test_resume_thread_keeps_checkpoint(session_factory):
    nodes = GraphNodes(session_factory)

    async def fake_teacher(state):
        return {
            "response": {
                "kind": "teacher_response",
                "text": f"reply to: {state.get('learner_message')}",
                "ui_action": None,
            }
        }

    nodes.teacher = fake_teacher  # type: ignore[assignment]
    app = build_workflow(session_factory, nodes=nodes)
    config = {"configurable": {"thread_id": "resume-1"}}

    first = await app.ainvoke(
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s1",
            "stage": "academy",
            "learner_message": "first",
        },
        config=config,
    )
    assert first["response"]["text"] == "reply to: first"

    # Same thread id resumes the checkpointed graph.
    second = await app.ainvoke(
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s1",
            "stage": "academy",
            "learner_message": "second",
        },
        config=config,
    )
    assert second["response"]["text"] == "reply to: second"


# -- database remains source of truth -------------------------------------


@pytest.mark.asyncio
async def test_load_context_reads_database(session_factory):
    await _seed_user(session_factory)
    nodes = GraphNodes(session_factory)
    out = await nodes.load_context({"user_id": "u1", "session_id": "s1"})
    assert out["trusted_user_id"] == "u1"
    assert out["persona"]["name"] == "Asha"
    assert out["teacher_config"]["name"] == "Sage"


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_teacher_turn_through_graph(session_factory):
    await _seed_user(session_factory)
    result = await run_event(
        session_factory,
        {
            "event": "teacher_turn",
            "user_id": "u1",
            "session_id": "s-live",
            "stage": "academy",
            "learner_message": "In one sentence, what is a quadratic?",
        },
        thread_id="live-1",
    )
    assert result["kind"] == "teacher_response"
    assert result["text"]

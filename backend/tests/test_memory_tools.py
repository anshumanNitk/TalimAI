"""Step 5 checks: memory tools (unit + ownership + idempotency + live tool loop)."""

import pytest
import pytest_asyncio
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.schemas import memory as m
from app.services.sarvam_service import SarvamService
from app.tools.memory_tools import MemoryTools, build_langchain_tools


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
async def test_profile_write_read(session: AsyncSession):
    tools = MemoryTools(session, "u1")
    assert (await tools.get_user_profile())["found"] is False

    await tools.save_user_profile(
        {
            "name": "Asha",
            "learning_domain": "mathematics",
            "learning_topic": "quadratics",
            "description": "I want to read graphs",
        }
    )
    await session.commit()

    result = await tools.get_user_profile()
    assert result["found"] is True
    assert result["profile"]["name"] == "Asha"


@pytest.mark.asyncio
async def test_user_id_is_forced_to_trusted(session: AsyncSession):
    tools = MemoryTools(session, "trusted-user")
    # Attempt to write as another user; the tool must override it.
    await tools.save_user_profile(
        {
            "user_id": "attacker",
            "name": "Mallory",
            "learning_domain": "coding",
            "learning_topic": "loops",
        }
    )
    await session.commit()

    assert (await tools.get_user_profile())["found"] is True
    other = MemoryTools(session, "attacker")
    assert (await other.get_user_profile())["found"] is False


@pytest.mark.asyncio
async def test_curriculum_ownership(session: AsyncSession):
    owner = MemoryTools(session, "u1")
    cur = m.Curriculum(domain="mathematics", topic="quadratics", goal="g")
    await owner.save_curriculum(cur.model_dump(mode="json"))
    await session.commit()

    assert (await owner.get_curriculum(cur.id))["found"] is True

    intruder = MemoryTools(session, "u2")
    assert (await intruder.get_curriculum(cur.id))["found"] is False


@pytest.mark.asyncio
async def test_invalid_payload_rejected(session: AsyncSession):
    tools = MemoryTools(session, "u1")
    with pytest.raises(ValidationError):
        await tools.save_user_profile(
            {"name": "X", "learning_domain": "cooking", "learning_topic": "y"}
        )


@pytest.mark.asyncio
async def test_conversation_message_idempotent(session: AsyncSession):
    tools = MemoryTools(session, "u1")
    msg = {
        "id": "msg-1",
        "session_id": "s1",
        "role": "user",
        "content": "hello",
        "learning_stage": "academy",
    }
    first = await tools.save_conversation_message(msg)
    await session.commit()
    second = await tools.save_conversation_message(msg)
    await session.commit()

    assert first["duplicate"] is False
    assert second["duplicate"] is True


@pytest.mark.asyncio
async def test_state_and_mastery(session: AsyncSession):
    tools = MemoryTools(session, "u1")
    await tools.update_session_state(
        {"session_id": "s1", "current_stage": "academy"}
    )
    await session.commit()
    state = await tools.get_current_state("s1")
    assert state["found"] is True
    assert state["state"]["current_stage"] == "academy"

    # Wrong learner cannot read the state.
    other = MemoryTools(session, "u2")
    assert (await other.get_current_state("s1"))["found"] is False

    mastery = await tools.get_mastery_progress()
    assert mastery["found"] is False


@pytest.mark.asyncio
async def test_langchain_tools_bound_to_trusted_user(session: AsyncSession):
    tools = build_langchain_tools(session, "u1")
    names = {t.name for t in tools}
    assert {
        "get_user_profile",
        "get_original_problem",
        "get_curriculum",
        "get_current_state",
        "get_mastery_progress",
        "save_user_profile",
        "save_original_problem",
        "save_curriculum",
        "update_session_state",
        "save_conversation_message",
    } <= names
    # No tool exposes a user_id argument.
    for t in tools:
        assert "user_id" not in t.args


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_sarvam_tool_loop_read_and_write(session: AsyncSession):
    """Real Sarvam tool-call loop: one read tool and one write tool."""
    tools = build_langchain_tools(session, "u1")
    by_name = {t.name: t for t in tools}
    svc = SarvamService()
    llm = svc.build_chat_model(max_tokens=512)
    llm_with_tools = llm.bind_tools(
        [by_name["get_user_profile"], by_name["save_user_profile"]]
    )

    # Turn 1: model should call get_user_profile (read).
    first = llm_with_tools.invoke(
        "Call get_user_profile to check whether the learner has a profile."
    )
    assert first.tool_calls, "expected a read tool call"
    read_call = first.tool_calls[0]
    assert read_call["name"] == "get_user_profile"
    read_result = await by_name[read_call["name"]].ainvoke(read_call["args"])
    assert read_result["found"] is False

    # Turn 2: model should call save_user_profile (write).
    second = llm_with_tools.invoke(
        "The learner is Asha, learning mathematics (topic: quadratics). "
        "Call save_user_profile with that data."
    )
    assert second.tool_calls, "expected a write tool call"
    write_call = second.tool_calls[0]
    assert write_call["name"] == "save_user_profile"
    write_result = await by_name[write_call["name"]].ainvoke(write_call["args"])
    await session.commit()
    assert write_result["saved"] is True

    # Verify the write landed for the trusted user.
    check = MemoryTools(session, "u1")
    assert (await check.get_user_profile())["found"] is True

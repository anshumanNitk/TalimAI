"""Tests for the dynamic Curriculum and Gym Village endpoints."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.services.auth_service import get_auth_service


@pytest_asyncio.fixture
async def client(tmp_path, enable_auth):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async def override_get_db():
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c, factory
    app.dependency_overrides.clear()
    await engine.dispose()


def _auth(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {get_auth_service().create_token(user_id)}"}


async def _seed_curriculum(factory, user_id: str) -> dict:
    """Persist a small curriculum with one gym, one situation and one assessment."""
    async with factory() as session:
        await repo.ensure_user(session, user_id)
        obj = m.LearningObjective(description="Order food politely")
        sub = m.SubTopic(
            name="Ordering",
            description="Ask for items",
            learning_objectives=[obj],
            recommended_playground="language_conversation",
        )
        module = m.Module(
            name="Ordering food",
            description="Order at a cafe",
            order=1,
            subtopic_ids=[sub.id],
        )
        asmt = m.Assessment(
            title="Cafe check",
            stage="gym",
            instructions="Order a coffee",
            items=[
                m.AssessmentItem(
                    prompt="Say one coffee please",
                    response_type="text",
                    learning_objective_ids=[obj.id],
                    evaluation_config={"expected": "secret-answer"},
                )
            ],
            rubric=[
                m.RubricCriterion(
                    name="Politeness", description="Uses kodi", weight=1.0, max_score=1.0
                )
            ],
            pass_score=0.6,
            learning_objective_ids=[obj.id],
        )
        badge = m.BadgeDefinition(name="Cafe badge", description="Cleared the cafe")
        sit = m.Situation(
            gym_id="",
            title="At the counter",
            description="Order a coffee",
            scenario="You are at a cafe",
            task="Order one coffee politely",
            difficulty="beginner",
            learning_objective_ids=[obj.id],
            assessment_id=asmt.id,
            playground=m.PlaygroundConfig(
                template_id="cafe",
                playground_type="language_conversation",
                initial_data={"npc": "waiter"},
                settings={"timer": 120},
            ),
        )
        gym = m.GymDefinition(
            title="The Darshini",
            description="Order like a regular",
            order=1,
            learning_objective_ids=[obj.id],
            situation_ids=[sit.id],
            prerequisite_gym_ids=[],
            badge_id=badge.id,
            map_position={"x": 300, "y": 400},
        )
        sit.gym_id = gym.id
        curriculum = m.Curriculum(
            domain="language",
            topic="kannada",
            goal="Order food",
            modules=[module],
            subtopics=[sub],
            assessment_ids=[asmt.id],
            gym_ids=[gym.id],
        )
        await repo.save_curriculum(session, user_id, curriculum)
        await repo.save_definition(session, user_id, "assessment", asmt)
        await repo.save_definition(session, user_id, "gym", gym)
        await repo.save_definition(session, user_id, "situation", sit)
        await repo.save_definition(session, user_id, "badge", badge)
        await session.commit()
        return {
            "curriculum": curriculum,
            "module": module,
            "objective": obj,
            "gym": gym,
            "situation": sit,
            "assessment": asmt,
        }


@pytest.mark.asyncio
async def test_curriculum_empty_when_none(client):
    c, _ = client
    r = await c.get("/api/curriculum", headers=_auth("u1"))
    assert r.status_code == 200
    body = r.json()
    assert body["curriculum"] is None
    assert body["modules"] == []


@pytest.mark.asyncio
async def test_curriculum_returns_modules_subtopics_objectives(client):
    c, factory = client
    seeded = await _seed_curriculum(factory, "u1")
    r = await c.get("/api/curriculum", headers=_auth("u1"))
    assert r.status_code == 200
    body = r.json()
    assert body["curriculum"]["topic"] == "kannada"
    assert len(body["modules"]) == 1
    mod = body["modules"][0]
    assert mod["name"] == "Ordering food"
    assert mod["status"] == "not_started"
    assert len(mod["subtopics"]) == 1
    assert mod["subtopics"][0]["name"] == "Ordering"
    assert mod["subtopics"][0]["objectives"][0]["description"] == "Order food politely"
    assert mod["subtopics"][0]["objectives"][0]["mastery_status"] == "not_started"


@pytest.mark.asyncio
async def test_curriculum_is_scoped_to_authenticated_learner(client):
    c, factory = client
    await _seed_curriculum(factory, "u1")
    r = await c.get("/api/curriculum", headers=_auth("u2"))
    assert r.status_code == 200
    assert r.json()["curriculum"] is None


@pytest.mark.asyncio
async def test_module_complete_updates_mastery_not_gym_badges(client):
    c, factory = client
    seeded = await _seed_curriculum(factory, "u1")
    module_id = seeded["module"].id
    r = await c.post(
        f"/api/curriculum/modules/{module_id}/complete",
        json={"score": 0.9},
        headers=_auth("u1"),
    )
    assert r.status_code == 200
    assert r.json()["ok"] is True

    # Mastery now reflects completion.
    r2 = await c.get("/api/curriculum", headers=_auth("u1"))
    mod = r2.json()["modules"][0]
    assert mod["status"] == "completed"
    assert mod["objectives"][0]["mastery_status"] == "mastered"

    # Gym progress and badges are untouched.
    r3 = await c.get("/api/gyms", headers=_auth("u1"))
    gym = r3.json()["gyms"][0]
    assert gym["progress"]["status"] == "unlocked"
    assert gym["progress"]["badge_awarded"] is False
    assert r3.json()["badges"] == []


@pytest.mark.asyncio
async def test_objective_free_module_completion_unlocks_next_without_notes_completing_it(client):
    c, factory = client
    seeded = await _seed_curriculum(factory, "u1")
    curriculum = seeded["curriculum"]
    first = curriculum.modules[0]
    first.subtopic_ids = []
    second = m.Module(name="Next lesson", description="Continue", order=2, subtopic_ids=[curriculum.subtopics[0].id])
    curriculum.modules.append(second)
    async with factory() as session:
        await repo.save_curriculum(session, "u1", curriculum)
        await session.commit()

    notes = await c.post(
        "/api/lesson/notes",
        json={"session_id": "s1", "module_id": first.id, "transcript": [{"role": "learner", "text": "A note"}]},
        headers=_auth("u1"),
    )
    assert notes.status_code == 200
    before = (await c.get("/api/curriculum", headers=_auth("u1"))).json()
    assert [mod["status"] for mod in before["modules"]] == ["not_started", "not_started"]

    response = await c.post(f"/api/curriculum/modules/{first.id}/complete", json={"score": 0.9}, headers=_auth("u1"))
    assert response.status_code == 200
    after = (await c.get("/api/curriculum", headers=_auth("u1"))).json()
    assert [mod["status"] for mod in after["modules"]] == ["completed", "not_started"]
    assert after["progress"]["completed_modules"] == [first.id]

    # Retrying after an interrupted response must not duplicate completion.
    assert (await c.post(f"/api/curriculum/modules/{first.id}/complete", json={"score": 0.9}, headers=_auth("u1"))).status_code == 200
    async with factory() as session:
        assert await repo.list_completed_module_ids(session, "u1") == {first.id}
        assert await repo.list_completed_module_ids(session, "u2") == set()


@pytest.mark.asyncio
async def test_shared_objective_does_not_complete_the_next_module(client):
    c, factory = client
    seeded = await _seed_curriculum(factory, "u1")
    curriculum = seeded["curriculum"]
    first = curriculum.modules[0]
    second = m.Module(name="Next lesson", description="Continue", order=2, subtopic_ids=first.subtopic_ids[:])
    curriculum.modules.append(second)
    async with factory() as session:
        await repo.save_curriculum(session, "u1", curriculum)
        await session.commit()
    assert (await c.post(f"/api/curriculum/modules/{first.id}/complete", json={"score": 0.9}, headers=_auth("u1"))).status_code == 200
    modules = (await c.get("/api/curriculum", headers=_auth("u1"))).json()["modules"]
    assert modules[0]["status"] == "completed"
    assert modules[1]["status"] != "completed"


@pytest.mark.asyncio
async def test_gyms_empty_when_no_curriculum(client):
    c, _ = client
    r = await c.get("/api/gyms", headers=_auth("u1"))
    assert r.status_code == 200
    assert r.json() == {"gyms": [], "badges": [], "championship": None}


@pytest.mark.asyncio
async def test_gyms_returns_definitions_and_situations(client):
    c, factory = client
    await _seed_curriculum(factory, "u1")
    r = await c.get("/api/gyms", headers=_auth("u1"))
    assert r.status_code == 200
    body = r.json()
    assert len(body["gyms"]) == 1
    gym = body["gyms"][0]
    assert gym["title"] == "The Darshini"
    assert gym["order"] == 1
    assert gym["map_position"] == {"x": 300, "y": 400}
    assert gym["badge"]["name"] == "Cafe badge"
    assert gym["unlocked"] is True
    assert len(gym["situations"]) == 1
    sit = gym["situations"][0]
    assert sit["title"] == "At the counter"
    assert sit["playground"]["playground_type"] == "language_conversation"
    assert sit["assessment"]["title"] == "Cafe check"


@pytest.mark.asyncio
async def test_gyms_never_expose_private_evaluation_config(client):
    c, factory = client
    await _seed_curriculum(factory, "u1")
    r = await c.get("/api/gyms", headers=_auth("u1"))
    assert "secret-answer" not in r.text
    assert "evaluation_config" not in r.text


@pytest.mark.asyncio
async def test_gyms_requires_auth(client, enable_auth):
    c, _ = client
    r = await c.get("/api/gyms")
    assert r.status_code == 401
    r2 = await c.get("/api/curriculum")
    assert r2.status_code == 401

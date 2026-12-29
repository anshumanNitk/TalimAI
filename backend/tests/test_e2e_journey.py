"""Step 14: end-to-end journey test (deterministic stubs for the LLM calls).

Walks the full product journey through the FastAPI surface:
onboarding -> plan -> teacher turn -> academy test -> gym -> badge -> championship
-> final report -> refresh/resume -> failure handling.

The LLM-backed agents are stubbed so the journey is fast and deterministic.
Live model behaviour is covered by the ``@pytest.mark.live`` tests elsewhere.
"""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.agents.evaluator import Evaluator
from app.agents.teacher import Teacher
from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.main import app
from app.api import routes as routes_module
from app.db import session as session_module
from app.schemas import memory as m
from app.schemas.agent_io import (
    EvaluatorOutput,
    LearningDesignerOutput,
    TeacherResponse,
)
from app.services.learning_designer import LearningDesigner


@pytest_asyncio.fixture
async def client(monkeypatch):
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    monkeypatch.setattr(routes_module, "SessionLocal", maker)

    async def _get_db():
        async with maker() as s:
            yield s

    app.dependency_overrides[session_module.get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()
    await engine.dispose()


# -- deterministic stubs for the LLM-backed agents -------------------------


def _stub_plan(monkeypatch):
    async def fake_run(self, session, inp, *, max_attempts=3):
        obj = m.LearningObjective(description="Read a quadratic graph")
        sub = m.SubTopic(name="Graphs", description="d", learning_objectives=[obj])
        mod = m.Module(name="M1", description="d", order=1, subtopic_ids=[sub.id])
        badge1 = m.BadgeDefinition(name="Badge 1", description="d")
        badge2 = m.BadgeDefinition(name="Badge 2", description="d")
        gym1 = m.GymDefinition(title="Gym 1", description="d", order=1, badge_id=badge1.id)
        gym2 = m.GymDefinition(
            title="Gym 2", description="d", order=2, badge_id=badge2.id,
            prerequisite_gym_ids=[gym1.id],
        )
        asmt_academy = m.Assessment(
            title="Academy test", stage="academy", pass_score=0.6,
            items=[m.AssessmentItem(prompt="2+3?", response_type="numeric",
                                    evaluation_config={"expected": 5}, max_score=2.0)],
            rubric=[m.RubricCriterion(name="Correctness", description="d", weight=1, max_score=2)],
            learning_objective_ids=[obj.id],
        )
        asmt_gym1 = m.Assessment(
            title="Gym 1 challenge", stage="gym", pass_score=0.6,
            items=[m.AssessmentItem(prompt="Shape it", response_type="text", max_score=2.0)],
            rubric=[m.RubricCriterion(name="Application", description="d", weight=1, max_score=2)],
            learning_objective_ids=[obj.id],
        )
        asmt_gym2 = m.Assessment(
            title="Gym 2 challenge", stage="gym", pass_score=0.6,
            items=[m.AssessmentItem(prompt="Shape it 2", response_type="text", max_score=2.0)],
            rubric=[m.RubricCriterion(name="Application", description="d", weight=1, max_score=2)],
            learning_objective_ids=[obj.id],
        )
        asmt_champ = m.Assessment(
            title="Championship", stage="championship", pass_score=0.7,
            items=[m.AssessmentItem(prompt="Solve the real problem", response_type="text", max_score=2.0)],
            rubric=[m.RubricCriterion(name="Mastery", description="d", weight=1, max_score=2)],
            learning_objective_ids=[obj.id],
        )
        sit1 = m.Situation(
            gym_id=gym1.id, title="Sit 1", description="d", scenario="s", task="t",
            assessment_id=asmt_gym1.id,
            playground=m.PlaygroundConfig(template_id="g", playground_type="math_graphical"),
        )
        sit2 = m.Situation(
            gym_id=gym2.id, title="Sit 2", description="d", scenario="s", task="t",
            assessment_id=asmt_gym2.id,
            playground=m.PlaygroundConfig(template_id="g", playground_type="math_graphical"),
        )
        sit_champ = m.Situation(
            gym_id="", title="Championship sit", description="d", scenario="s", task="t",
            assessment_id=asmt_champ.id,
            playground=m.PlaygroundConfig(template_id="g", playground_type="math_graphical"),
        )
        gym1.situation_ids = [sit1.id]
        gym2.situation_ids = [sit2.id]
        curriculum = m.Curriculum(
            domain=inp.domain, topic=inp.topic, goal=inp.goal,
            modules=[mod], subtopics=[sub],
            assessment_ids=[asmt_academy.id, asmt_gym1.id, asmt_gym2.id, asmt_champ.id],
            gym_ids=[gym1.id, gym2.id],
        )
        championship = m.ChampionshipMemory(
            user_id=inp.user_id, original_problem_id=inp.original_problem_id or "",
            unlocked=False, challenge_situation_id=sit_champ.id, assessment_id=asmt_champ.id,
        )
        plan = LearningDesignerOutput(
            curriculum=curriculum,
            assessments=[asmt_academy, asmt_gym1, asmt_gym2, asmt_champ],
            gyms=[gym1, gym2],
            situations=[sit1, sit2, sit_champ],
            badge_definitions=[badge1, badge2],
            championship=championship,
        )
        await self.persist(session, inp.user_id, plan)
        return plan

    monkeypatch.setattr(LearningDesigner, "run", fake_run)


def _stub_teacher(monkeypatch):
    async def fake_respond(self, session, inp, *, allowed_tool_ids=None):
        return TeacherResponse(text=f"Sage reply to: {inp.learner_message}")

    monkeypatch.setattr(Teacher, "respond", fake_respond)


@pytest.mark.asyncio
async def test_anonymous_onboarding_loads_curriculum_and_gyms_for_same_learner(client, monkeypatch):
    """Bootstrapping the cookie keeps concurrent post-plan reads on one identity."""
    import asyncio
    from app.api import deps
    from app.core.config import Settings

    monkeypatch.setattr(deps, "get_settings", lambda: Settings(auth_enabled=False))
    _stub_plan(monkeypatch)
    assert (await client.get("/api/auth/me")).status_code == 200
    assert client.cookies.get("talim_anon_id")
    saved = await client.post("/api/onboarding", json={"name": "Asha", "track": "maths", "goal": "Read graphs"})
    assert saved.status_code == 200
    plan = await client.post("/api/plan", json={"domain": "mathematics", "topic": "quadratics", "goal": "Read graphs"})
    assert plan.status_code == 200
    snapshot = plan.json()["curriculum_view"]
    assert snapshot["curriculum"]["id"] == plan.json()["curriculum_id"]
    assert len(snapshot["modules"]) == plan.json()["modules"] > 0
    assert all("evaluation_config" not in assessment for assessment in snapshot["assessments"])
    curriculum, gyms = await asyncio.gather(client.get("/api/curriculum"), client.get("/api/gyms"))
    assert curriculum.json()["curriculum"]["id"] == plan.json()["curriculum_id"]
    assert gyms.json()["curriculum_id"] == plan.json()["curriculum_id"]
    assert curriculum.json()["modules"] and gyms.json()["gyms"]


def _stub_evaluator(monkeypatch, *, verdict="pass", percentage=80.0):
    async def fake_evaluate(self, session, inp):
        attempt = await self._get_attempt(session, inp.attempt_id)
        scorecard = m.ScoreCard(
            assessment_id=attempt.assessment_id,
            attempt_id=attempt.id,
            total_score=percentage / 100 * 2,
            max_score=2,
            percentage=percentage,
            verdict=verdict,
        )
        from app.repositories import memory_repo as repo

        await repo.save_scorecard(session, attempt.user_id, scorecard)
        attempt.scorecard_id = scorecard.id
        attempt.status = "evaluated"
        attempt.passed = verdict == "pass"
        await repo.save_attempt(session, attempt)
        return EvaluatorOutput(scorecard=scorecard)

    async def _get_attempt(self, session, attempt_id):
        from app.repositories import memory_repo as repo

        return await repo.get_attempt(session, attempt_id)

    monkeypatch.setattr(Evaluator, "evaluate", fake_evaluate)
    monkeypatch.setattr(Evaluator, "_get_attempt", _get_attempt, raising=False)


# -- the journey -----------------------------------------------------------


@pytest.mark.asyncio
async def test_full_journey(client: AsyncClient, monkeypatch):
    _stub_plan(monkeypatch)
    _stub_teacher(monkeypatch)
    _stub_evaluator(monkeypatch, verdict="pass", percentage=80.0)
    from app.services.auth_service import get_auth_service as _gas
    headers = {"Authorization": "Bearer " + _gas().create_token("u1")}

    # 1. Onboarding saved and reloaded
    r = await client.post(
        "/api/onboarding",
        json={
            "name": "Asha",
            "track": "maths",
            "level": "beginner",
            "goal": "Read a quadratic from its graph",
            "description": "I want to read graphs",
            "original_problem": "I need to read graphs at work",
        },
        headers=headers,
    )
    assert r.status_code == 200
    op_id = r.json()["original_problem_id"]
    assert op_id

    r = await client.get("/api/profile", headers=headers)
    assert r.json()["profile"]["name"] == "Asha"

    # 2-3. Learning Designer creates and persists a valid plan
    r = await client.post(
        "/api/plan",
        json={
            "domain": "mathematics",
            "topic": "quadratics",
            "goal": "read graphs",
            "original_problem_id": op_id,
            "original_problem_description": "I need to read graphs at work",
        },
        headers=headers,
    )
    assert r.status_code == 200
    plan = r.json()
    assert plan["kind"] == "learning_plan"
    assert plan["gyms"] == 2
    assert plan["championship"] is True

    r = await client.get("/api/plan", headers=headers)
    curriculum = r.json()["curriculum"]
    assert curriculum is not None
    assert len(curriculum["gym_ids"]) == 2

    # 4. Teacher answers from context
    r = await client.post(
        "/api/teacher/turn",
        json={"session_id": "s1", "message": "Why does a positive a open upward?", "stage": "academy"},
        headers=headers,
    )
    assert r.status_code == 200
    assert r.json()["kind"] == "teacher_response"
    assert "Sage reply" in r.json()["text"]

    # 10-11. Academy test: attempt -> submit -> scorecard; no gym badge
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "academy-1", "stage": "academy"},
        headers=headers,
    )
    academy_attempt = r.json()["attempt_id"]
    r = await client.post(
        f"/api/attempts/{academy_attempt}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "numeric", "text_response": "5"}]},
        headers=headers,
    )
    assert r.status_code == 200
    assert r.json()["verdict"] == "pass"

    r = await client.get("/api/progress", headers=headers)
    assert r.json()["badges"] == []  # academy pass awards no gym badge

    # 12-15. Gym challenge: attempt -> submit -> badge + unlock next gym
    # Find gym ids from the curriculum
    gym_ids = curriculum["gym_ids"]
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "gym-1", "stage": "gym", "gym_id": gym_ids[0]},
        headers=headers,
    )
    gym_attempt = r.json()["attempt_id"]
    r = await client.post(
        f"/api/attempts/{gym_attempt}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "text", "text_response": "done"}]},
        headers=headers,
    )
    assert r.status_code == 200
    assert r.json()["progression"]["gym_cleared"] is True
    assert r.json()["progression"]["badge_awarded"] is True

    r = await client.get("/api/progress", headers=headers)
    progress = r.json()
    assert len(progress["badges"]) == 1
    # gym2 unlocked
    gym2_progress = next(g for g in progress["gyms"] if g["gym_id"] == gym_ids[1])
    assert gym2_progress["status"] == "unlocked"

    # 16-17. Championship gated until all gyms cleared
    assert progress["championship"]["unlocked"] is False

    # Clear gym2 -> championship unlocks
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "gym-2", "stage": "gym", "gym_id": gym_ids[1]},
        headers=headers,
    )
    gym2_attempt = r.json()["attempt_id"]
    r = await client.post(
        f"/api/attempts/{gym2_attempt}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "text", "text_response": "done"}]},
        headers=headers,
    )
    assert r.json()["progression"]["championship_unlocked"] is True

    # 18. Championship completion + final report compares baseline
    # Baseline attempt first
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "baseline-1", "stage": "baseline"},
        headers=headers,
    )
    baseline_attempt = r.json()["attempt_id"]
    await client.post(
        f"/api/attempts/{baseline_attempt}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "text", "text_response": "x"}]},
        headers=headers,
    )

    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "champ-1", "stage": "championship"},
        headers=headers,
    )
    champ_attempt = r.json()["attempt_id"]
    r = await client.post(
        f"/api/attempts/{champ_attempt}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "text", "text_response": "final"}]},
        headers=headers,
    )
    assert r.status_code == 200

    r = await client.get("/api/championship/report", headers=headers)
    assert r.status_code == 200
    report = r.json()
    assert report["championship"]["completed"] is True
    assert "comparison" in report

    # 19. Refresh/resume: progress still loads
    r = await client.get("/api/progress", headers=headers)
    assert r.status_code == 200
    assert len(r.json()["badges"]) == 2


@pytest.mark.asyncio
async def test_dynamic_curriculum_and_gym_journey(client: AsyncClient, monkeypatch):
    """The Curriculum and Gym screens read backend-generated data end to end."""
    _stub_plan(monkeypatch)
    _stub_teacher(monkeypatch)
    _stub_evaluator(monkeypatch, verdict="pass", percentage=80.0)
    from app.services.auth_service import get_auth_service as _gas

    headers = {"Authorization": "Bearer " + _gas().create_token("u1")}

    # Before a plan exists, both screens report empty (no demo fallback).
    r = await client.get("/api/curriculum", headers=headers)
    assert r.json()["curriculum"] is None
    assert r.json()["modules"] == []
    r = await client.get("/api/gyms", headers=headers)
    assert r.json()["gyms"] == []

    # Generate the plan.
    r = await client.post(
        "/api/plan",
        json={"domain": "mathematics", "topic": "quadratics", "goal": "read graphs"},
        headers=headers,
    )
    assert r.status_code == 200

    # Curriculum screen shows backend modules, subtopics and objectives.
    r = await client.get("/api/curriculum", headers=headers)
    body = r.json()
    assert body["curriculum"] is not None
    assert len(body["modules"]) == 1
    mod = body["modules"][0]
    assert mod["name"] == "M1"
    assert mod["subtopics"][0]["name"] == "Graphs"
    assert mod["subtopics"][0]["objectives"][0]["description"] == "Read a quadratic graph"
    assert mod["status"] == "not_started"

    # Gym Village shows the backend Gym count (2), situations and prerequisites.
    r = await client.get("/api/gyms", headers=headers)
    gyms_body = r.json()
    assert len(gyms_body["gyms"]) == 2
    assert gyms_body["gyms"][0]["title"] == "Gym 1"
    assert gyms_body["gyms"][1]["prerequisite_gym_ids"] == [gyms_body["gyms"][0]["id"]]
    assert gyms_body["gyms"][0]["situations"][0]["title"] == "Sit 1"
    assert gyms_body["championship"] is not None
    assert gyms_body["championship"]["situation"]["title"] == "Championship sit"

    # Completing an Academy module updates mastery but never awards a Gym badge.
    r = await client.post(
        f"/api/curriculum/modules/{mod['id']}/complete",
        json={"score": 0.9},
        headers=headers,
    )
    assert r.status_code == 200
    r = await client.get("/api/curriculum", headers=headers)
    assert r.json()["modules"][0]["status"] == "completed"
    r = await client.get("/api/gyms", headers=headers)
    assert r.json()["badges"] == []
    assert r.json()["gyms"][0]["progress"]["badge_awarded"] is False

    # Clearing a Gym awards its badge and persists across a refresh.
    gym_id = gyms_body["gyms"][0]["id"]
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "gym-1", "stage": "gym", "gym_id": gym_id},
        headers=headers,
    )
    attempt_id = r.json()["attempt_id"]
    await client.post(
        f"/api/attempts/{attempt_id}/submit",
        json={"answers": [{"assessment_item_id": "i1", "response_type": "text", "text_response": "done"}]},
        headers=headers,
    )
    r = await client.get("/api/gyms", headers=headers)
    refreshed = r.json()
    cleared = next(g for g in refreshed["gyms"] if g["id"] == gym_id)
    assert cleared["cleared"] is True
    assert cleared["progress"]["badge_awarded"] is True
    assert len(refreshed["badges"]) == 1


@pytest.mark.asyncio
async def test_failure_handling_does_not_corrupt_state(client: AsyncClient, monkeypatch):
    """A failing agent returns a useful error without corrupting learner state."""
    _stub_plan(monkeypatch)

    async def failing_teacher(self, session, inp, *, allowed_tool_ids=None):
        raise RuntimeError("model unavailable")

    monkeypatch.setattr(Teacher, "respond", failing_teacher)
    from app.services.auth_service import get_auth_service as _gas
    headers = {"Authorization": "Bearer " + _gas().create_token("u1")}

    await client.post(
        "/api/onboarding",
        json={"name": "Asha", "track": "maths", "goal": "g"},
        headers=headers,
    )
    r = await client.post(
        "/api/teacher/turn",
        json={"session_id": "s1", "message": "hi", "stage": "academy"},
        headers=headers,
    )
    # The graph surfaces the error as a 502 (or 500) — not a crash.
    assert r.status_code in (500, 502)

    # Profile is still intact after the failure.
    r = await client.get("/api/profile", headers=headers)
    assert r.status_code == 200
    assert r.json()["profile"]["name"] == "Asha"

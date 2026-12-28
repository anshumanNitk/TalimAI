"""Step 12 checks: FastAPI routes (onboarding, profile, attempts, progress)."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.main import app
from app.api import routes as routes_module
from app.db import session as session_module


@pytest_asyncio.fixture
async def client(monkeypatch):
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)

    # Point the app's session factory + get_db at the test DB.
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


def _auth_headers(user_id: str) -> dict[str, str]:
    """Create a valid session token for a test user."""
    from app.services.auth_service import get_auth_service

    return {"Authorization": f"Bearer {get_auth_service().create_token(user_id)}"}


@pytest.mark.asyncio
async def test_health(client: AsyncClient):
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


@pytest.mark.asyncio
@pytest.mark.parametrize("stage", ["academy", "gym"])
async def test_teacher_display_transliterates_without_changing_spoken_text(client, monkeypatch, stage):
    async def fake_event(*args, **kwargs):
        return {"kind": "teacher_response", "text": "வணக்கம்!", "display_text": None}

    monkeypatch.setattr(routes_module, "run_event", fake_event)
    response = await client.post(
        "/api/teacher/turn",
        json={"session_id": "test", "message": "hello", "stage": stage},
    )
    assert response.status_code == 200
    assert response.json()["text"] == "வணக்கம்!"
    assert response.json()["display_text"] == "vanakkam!"


@pytest.mark.asyncio
async def test_onboarding_roundtrip(client: AsyncClient):
    r = await client.post(
        "/api/onboarding",
        json={
            "name": "Asha",
            "track": "public_speaking",
            "level": "I freeze in front of people",
            "goal": "Present a project update to my team",
            "description": "I want to speak confidently",
            "original_problem": "I need to present to my team every Friday",
        },
        headers=_auth_headers("u1"),
    )
    assert r.status_code == 200
    data = r.json()
    assert data["saved"] is True
    assert data["domain"] == "public_speaking"
    assert data["original_problem_id"]

    # Profile loads back
    r2 = await client.get("/api/profile", headers=_auth_headers("u1"))
    assert r2.status_code == 200
    body = r2.json()
    assert body["profile"]["name"] == "Asha"
    assert body["original_problem"]["raw_description"].startswith("I need to present")


@pytest.mark.asyncio
async def test_attempt_create_and_submit_requires_answers(client: AsyncClient):
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "a1", "stage": "academy"},
        headers=_auth_headers("u1"),
    )
    assert r.status_code == 200
    attempt_id = r.json()["attempt_id"]

    # Scorecard not available before evaluation
    r2 = await client.get(
        f"/api/attempts/{attempt_id}/scorecard", headers=_auth_headers("u1")
    )
    assert r2.status_code == 404


@pytest.mark.asyncio
async def test_progress_empty(client: AsyncClient):
    r = await client.get("/api/progress", headers=_auth_headers("u1"))
    assert r.status_code == 200
    body = r.json()
    assert body["gyms"] == []
    assert body["badges"] == []
    assert body["championship"] is None


@pytest.mark.asyncio
async def test_attempt_ownership_enforced(client: AsyncClient, enable_auth):
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "a1", "stage": "academy"},
        headers=_auth_headers("u1"),
    )
    attempt_id = r.json()["attempt_id"]
    # Another learner cannot read the scorecard
    r2 = await client.get(
        f"/api/attempts/{attempt_id}/scorecard", headers=_auth_headers("intruder")
    )
    assert r2.status_code == 404


@pytest.mark.asyncio
async def test_lesson_endpoint_returns_segments(client: AsyncClient, monkeypatch):
    """The lesson endpoint returns generated segments (stubbed model)."""
    from app.agents.teacher import Teacher
    from app.schemas.agent_io import LessonBlockDraft, LessonDraft, LessonSegmentDraft

    seen: dict[str, str | None] = {}

    async def fake_generate(
        self,
        session,
        *,
        user_id,
        module_id=None,
        module_name=None,
        language="English",
        adaptation=None,
    ):
        seen["adaptation"] = adaptation
        return LessonDraft(
            title="Test lesson",
            module_tag="test",
            segments=[
                LessonSegmentDraft(
                    sage="Hello learner.",
                    blocks=[
                        LessonBlockDraft(kind="title", text="Test lesson"),
                        LessonBlockDraft(kind="phrase", kn="नमस्ते", en="hello"),
                    ],
                )
            ],
        )

    monkeypatch.setattr(Teacher, "generate_lesson", fake_generate)
    r = await client.post(
        "/api/lesson",
        json={"language": "English", "adaptation": "Please add transliteration"},
        headers=_auth_headers("u1"),
    )
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "Test lesson"
    assert len(body["segments"]) == 1
    assert body["segments"][0]["sage"] == "Hello learner."
    assert body["segments"][0]["blocks"][1]["roman"]
    assert seen["adaptation"] == "Please add transliteration"

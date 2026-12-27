"""Task 1 checks: real authentication (register/login/logout/me, token security)."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.main import app
from app.api import routes as routes_module
from app.db import session as session_module
from app.services.auth_service import AuthService, hash_password, verify_password


@pytest_asyncio.fixture
async def client(monkeypatch, enable_auth):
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


def test_password_hash_and_verify():
    h = hash_password("secret123")
    assert h.startswith("scrypt$")
    assert verify_password("secret123", h) is True
    assert verify_password("wrong", h) is False


def test_token_roundtrip_and_expiry():
    svc = AuthService()
    token = svc.create_token("u1")
    assert svc.verify_token(token) == "u1"
    expired = svc.create_token("u1", ttl_seconds=-1)
    with pytest.raises(Exception):
        svc.verify_token(expired)
    with pytest.raises(Exception):
        svc.verify_token("garbage.token")


@pytest.mark.asyncio
async def test_register_login_me_logout(client: AsyncClient):
    r = await client.post(
        "/api/auth/register", json={"email": "a@example.com", "password": "secret123"}
    )
    assert r.status_code == 200
    assert r.json()["email"] == "a@example.com"
    # Cookie set
    assert "talim_session" in r.cookies

    r = await client.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["email"] == "a@example.com"

    # Logout clears the session
    r = await client.post("/api/auth/logout")
    assert r.status_code == 200
    r = await client.get("/api/auth/me")
    assert r.status_code == 401

    # Login again
    r = await client.post(
        "/api/auth/login", json={"email": "a@example.com", "password": "secret123"}
    )
    assert r.status_code == 200
    r = await client.get("/api/auth/me")
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_duplicate_email_rejected(client: AsyncClient):
    await client.post(
        "/api/auth/register", json={"email": "b@example.com", "password": "secret123"}
    )
    r = await client.post(
        "/api/auth/register", json={"email": "b@example.com", "password": "secret123"}
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_wrong_password_rejected(client: AsyncClient):
    await client.post(
        "/api/auth/register", json={"email": "c@example.com", "password": "secret123"}
    )
    r = await client.post(
        "/api/auth/login", json={"email": "c@example.com", "password": "wrong"}
    )
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_unauthenticated_rejected(client: AsyncClient):
    r = await client.get("/api/profile")
    assert r.status_code == 401
    r = await client.get("/api/progress")
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_x_user_id_header_cannot_impersonate(client: AsyncClient):
    """The old X-User-Id header must not grant access."""
    r = await client.get("/api/profile", headers={"X-User-Id": "victim"})
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_expired_token_rejected(client: AsyncClient):
    svc = AuthService()
    expired = svc.create_token("u1", ttl_seconds=-10)
    r = await client.get(
        "/api/profile", headers={"Authorization": f"Bearer {expired}"}
    )
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_learner_cannot_read_other_learners_records(client: AsyncClient):
    """A valid token for user A cannot read user B's attempt."""
    from app.services.auth_service import get_auth_service

    # Create an attempt as user A
    token_a = get_auth_service().create_token("user-a")
    r = await client.post(
        "/api/attempts",
        json={"assessment_id": "a1", "stage": "academy"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    attempt_id = r.json()["attempt_id"]

    # User B cannot read it
    token_b = get_auth_service().create_token("user-b")
    r2 = await client.get(
        f"/api/attempts/{attempt_id}/scorecard",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert r2.status_code == 404

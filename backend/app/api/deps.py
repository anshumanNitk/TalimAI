"""API dependencies.

``get_current_user_id`` resolves the learner identity.

Auth is disabled by default for the POC (``AUTH_ENABLED=false``). In that mode
each browser gets its own anonymous learner id stored in an HttpOnly cookie, so
one browser can never see another browser's profile, curriculum or progress.
When ``AUTH_ENABLED=true`` it validates a session token (HttpOnly cookie or
``Authorization: Bearer`` header) and rejects unauthenticated requests.
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException, Request, Response

from app.core.config import get_settings
from app.services.auth_service import AuthError, get_auth_service

# Cookie that isolates one browser's anonymous learner data while auth is off.
ANON_COOKIE = "talim_anon_id"

# Fallback learner id used only when a cookie cannot be set (e.g. a bare test
# client that does not persist cookies).
DEMO_USER_ID = "demo-user"


def _extract_token(request: Request) -> str | None:
    settings = get_settings()
    token = request.cookies.get(settings.auth_cookie_name)
    if token:
        return token
    auth = request.headers.get("Authorization")
    if auth and auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


async def get_current_user_id(request: Request, response: Response) -> str:
    """Return the learner id.

    With auth disabled (default) this is a per-browser anonymous id kept in a
    cookie, so learners never share data. With auth enabled it validates the
    session token and raises 401 when missing/invalid.
    """
    settings = get_settings()
    if not settings.auth_enabled:
        anon = request.cookies.get(ANON_COOKIE)
        if not anon:
            anon = f"anon-{uuid4().hex[:16]}"
            response.set_cookie(
                ANON_COOKIE,
                anon,
                httponly=True,
                secure=settings.auth_cookie_secure,
                samesite=settings.auth_cookie_samesite,
                max_age=60 * 60 * 24 * 30,
            )
        return anon

    token = _extract_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    try:
        return get_auth_service().verify_token(token)
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

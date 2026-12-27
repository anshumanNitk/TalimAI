"""API dependencies.

``get_current_user_id`` resolves the learner identity.

Auth is disabled by default for the POC (``AUTH_ENABLED=false``): every request
resolves to a single demo learner so the app works without a login screen. When
``AUTH_ENABLED=true`` it validates a session token (HttpOnly cookie or
``Authorization: Bearer`` header) and rejects unauthenticated requests.
"""

from __future__ import annotations

from fastapi import HTTPException, Request

from app.core.config import get_settings
from app.services.auth_service import AuthError, get_auth_service

# The single learner used while authentication is disabled.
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


async def get_current_user_id(request: Request) -> str:
    """Return the learner id.

    With auth disabled (default) this is always the demo learner. With auth
    enabled it validates the session token and raises 401 when missing/invalid.
    """
    settings = get_settings()
    if not settings.auth_enabled:
        return DEMO_USER_ID

    token = _extract_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    try:
        return get_auth_service().verify_token(token)
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

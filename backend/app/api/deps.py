"""API dependencies.

``get_current_user_id`` resolves the trusted learner identity from a validated
session token (HttpOnly cookie or ``Authorization: Bearer`` header). The
``X-User-Id`` header is no longer trusted as identity.
"""

from __future__ import annotations

from fastapi import HTTPException, Request

from app.core.config import get_settings
from app.services.auth_service import AuthError, get_auth_service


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
    """Return the authenticated learner id, or raise 401."""
    token = _extract_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    try:
        return get_auth_service().verify_token(token)
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc

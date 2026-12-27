"""Minimal secure authentication: password hashing + signed expiring tokens.

Uses only the Python standard library (no extra dependencies):
- Passwords are hashed with ``hashlib.scrypt`` and a per-user random salt.
- Session tokens are ``base64(payload).base64(hmac_sha256)`` with an expiry.
- The signing secret comes from settings (``AUTH_SECRET``), never hardcoded.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any

from app.core.config import Settings, get_settings


class AuthError(ValueError):
    """Raised when a token is missing, malformed, expired or invalid."""


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def hash_password(password: str) -> str:
    """Hash a password with scrypt + random salt. Returns ``scrypt$salt$hash``."""
    salt = os.urandom(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32
    )
    return f"scrypt${_b64e(salt)}${_b64e(digest)}"


def verify_password(password: str, stored: str) -> bool:
    """Verify a password against a stored ``scrypt$salt$hash`` value."""
    try:
        scheme, salt_b64, hash_b64 = stored.split("$", 2)
    except ValueError:
        return False
    if scheme != "scrypt":
        return False
    salt = _b64d(salt_b64)
    expected = _b64d(hash_b64)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32
    )
    return hmac.compare_digest(digest, expected)


class AuthService:
    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def _secret(self) -> bytes:
        return self._settings.auth_secret.get_secret_value().encode("utf-8")

    def create_token(self, user_id: str, *, ttl_seconds: int | None = None) -> str:
        """Create a signed, expiring session token for ``user_id``."""
        ttl = ttl_seconds if ttl_seconds is not None else self._settings.auth_token_ttl_seconds
        payload = {"sub": user_id, "exp": int(time.time()) + ttl}
        body = _b64e(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
        sig = _b64e(hmac.new(self._secret(), body.encode("ascii"), hashlib.sha256).digest())
        return f"{body}.{sig}"

    def verify_token(self, token: str) -> str:
        """Validate a token and return the user id. Raises ``AuthError``."""
        if not token or "." not in token:
            raise AuthError("Malformed token.")
        body, sig = token.rsplit(".", 1)
        expected = _b64e(
            hmac.new(self._secret(), body.encode("ascii"), hashlib.sha256).digest()
        )
        if not hmac.compare_digest(sig, expected):
            raise AuthError("Invalid token signature.")
        try:
            payload: dict[str, Any] = json.loads(_b64d(body))
        except Exception as exc:  # noqa: BLE001
            raise AuthError("Invalid token payload.") from exc
        if int(payload.get("exp", 0)) < int(time.time()):
            raise AuthError("Token expired.")
        sub = payload.get("sub")
        if not sub:
            raise AuthError("Token has no subject.")
        return str(sub)


def get_auth_service() -> AuthService:
    return AuthService()

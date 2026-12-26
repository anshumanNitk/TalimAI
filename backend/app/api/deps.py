"""API dependencies.

``get_current_user_id`` resolves the trusted learner identity. Until real auth
exists this reads the ``X-User-Id`` header and falls back to a demo learner.
The LLM never chooses the user id; it always comes from this trusted context.
"""

from __future__ import annotations

from fastapi import Header

DEMO_USER_ID = "demo-user"


async def get_current_user_id(
    x_user_id: str | None = Header(default=None, alias="X-User-Id"),
) -> str:
    """Return the trusted learner id for this request."""
    return (x_user_id or DEMO_USER_ID).strip() or DEMO_USER_ID

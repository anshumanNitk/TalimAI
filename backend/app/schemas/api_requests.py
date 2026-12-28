"""FastAPI request/response bodies (integration-only).

Kept separate from the canonical learner memory models.
"""

from typing import Literal

from pydantic import Field

from app.schemas.memory import AppModel


class OnboardingProfileRequest(AppModel):
    """Maps the frontend onboarding Profile plus the new free-form fields."""

    name: str
    avatar: str | None = None
    level: str | None = None
    goal: str | None = None
    track: Literal["kannada", "maths", "coding", "public_speaking"]

    # Free-form fields (user's own words).
    description: str = ""
    original_problem: str | None = None

    preferred_language: str = "English"

    # Dynamic selections from the onboarding flow. When provided these override
    # the track-derived defaults so the curriculum matches the learner's choice.
    domain: str | None = None
    topic: str | None = None
    language_code: str | None = None
    # The final onboarding step always begins a new journey, rather than
    # showing a curriculum generated during an earlier run.
    fresh_start: bool = False


class TeacherTurnRequest(AppModel):
    session_id: str
    message: str
    language: str = "English"
    module_id: str | None = None
    subtopic_id: str | None = None
    gym_id: str | None = None
    situation_id: str | None = None


class HealthResponse(AppModel):
    status: str
    app: str
    environment: str
    sarvam_configured: bool

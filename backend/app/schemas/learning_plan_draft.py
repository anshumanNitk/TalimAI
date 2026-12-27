"""Draft schema for the Learning Designer's structured output.

Relationships are expressed by *nesting* (situations inside gyms, assessments
inline) rather than by cross-reference keys, so the model does not have to
invent matching keys across many lists. The Learning Designer service flattens
this draft into the canonical memory models and generates all IDs.

Only objective keys and subtopic keys are referenced by key (small, local
lists the model handles reliably).
"""

from typing import Any, Literal

from pydantic import Field

from app.schemas.memory import AppModel, Difficulty, PlaygroundType


class ObjectiveDraft(AppModel):
    key: str
    description: str


class SubTopicDraft(AppModel):
    key: str
    name: str
    description: str
    prerequisite_keys: list[str] = Field(default_factory=list)
    objective_keys: list[str] = Field(default_factory=list)
    recommended_playground: PlaygroundType = "general"


class ModuleDraft(AppModel):
    key: str
    name: str
    description: str
    order: int
    subtopic_keys: list[str] = Field(default_factory=list)


class AssessmentItemDraft(AppModel):
    prompt: str
    response_type: Literal[
        "text", "multiple_choice", "numeric", "code", "speech", "structured"
    ]
    objective_keys: list[str] = Field(default_factory=list)
    max_score: float = 1.0
    evaluation_config: dict[str, Any] = Field(default_factory=dict)


class RubricDraft(AppModel):
    name: str
    description: str
    weight: float
    max_score: float


class AssessmentDraft(AppModel):
    title: str
    stage: Literal["baseline", "academy", "gym", "championship"]
    instructions: str = ""
    items: list[AssessmentItemDraft] = Field(default_factory=list)
    rubric: list[RubricDraft] = Field(default_factory=list)
    pass_score: float = 0.6
    max_hints: int = 2
    time_limit_seconds: int | None = None
    objective_keys: list[str] = Field(default_factory=list)


class PlaygroundDraft(AppModel):
    template_id: str = "general"
    playground_type: PlaygroundType = "general"
    initial_data: dict[str, Any] = Field(default_factory=dict)
    settings: dict[str, Any] = Field(default_factory=dict)


class SituationDraft(AppModel):
    title: str
    description: str
    scenario: str
    task: str
    difficulty: Difficulty = "beginner"
    objective_keys: list[str] = Field(default_factory=list)
    assessment: AssessmentDraft | None = None
    playground: PlaygroundDraft = Field(default_factory=PlaygroundDraft)


class BadgeDraft(AppModel):
    name: str
    description: str = ""
    image_id: str | None = None


class GymDraft(AppModel):
    title: str
    description: str
    order: int
    objective_keys: list[str] = Field(default_factory=list)
    # Prerequisite gyms referenced by their ``order`` number.
    prerequisite_gym_orders: list[int] = Field(default_factory=list)
    # Optional: the Learning Designer synthesizes a badge when omitted.
    badge: BadgeDraft | None = None
    map_position: dict[str, float] = Field(default_factory=dict)
    situations: list[SituationDraft] = Field(default_factory=list)


class ChampionshipDraft(AppModel):
    """The final challenge is a single situation (which carries its assessment)."""

    situation: SituationDraft


class LearningPlanDraft(AppModel):
    """Full learning plan draft produced by the Learning Designer."""

    domain: Literal["language", "public_speaking", "mathematics", "coding"]
    topic: str
    goal: str
    prerequisites: list[str] = Field(default_factory=list)
    pass_criteria: dict[str, Any] = Field(default_factory=dict)

    objectives: list[ObjectiveDraft] = Field(default_factory=list)
    subtopics: list[SubTopicDraft] = Field(default_factory=list)
    modules: list[ModuleDraft] = Field(default_factory=list)

    academy_assessments: list[AssessmentDraft] = Field(default_factory=list)
    gyms: list[GymDraft] = Field(default_factory=list)
    championship: ChampionshipDraft | None = None
    notes: str = ""

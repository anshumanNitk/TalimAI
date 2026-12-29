"""Integration-only input/output contracts for the three logical agents.

These wrap the canonical memory models for agent calls. They are NOT part of
the canonical learner memory schema.
"""

from typing import Any, Literal

from pydantic import Field

from app.schemas.memory import (
    AppModel,
    Assessment,
    BadgeDefinition,
    ChampionshipMemory,
    Curriculum,
    GymDefinition,
    LearningStage,
    ScoreCard,
    Situation,
)
from app.schemas.ui_actions import UIAction


# ---------------------------------------------------------------------------
# Learning Designer
# ---------------------------------------------------------------------------


class LearningDesignerInput(AppModel):
    user_id: str
    session_id: str | None = None
    domain: Literal["language", "public_speaking", "mathematics", "coding"]
    topic: str
    goal: str
    original_problem_id: str | None = None
    original_problem_description: str | None = None
    preferred_language: str = "English"
    experience_level: str | None = None
    replace_existing: bool = False
    available_playground_types: list[str] = Field(default_factory=list)


class LearningDesignerOutput(AppModel):
    curriculum: Curriculum
    assessments: list[Assessment] = Field(default_factory=list)
    gyms: list[GymDefinition] = Field(default_factory=list)
    situations: list[Situation] = Field(default_factory=list)
    badge_definitions: list[BadgeDefinition] = Field(default_factory=list)
    championship: ChampionshipMemory | None = None
    notes: str = ""


# ---------------------------------------------------------------------------
# Teacher / Sage
# ---------------------------------------------------------------------------


class TeacherTurnInput(AppModel):
    user_id: str
    session_id: str
    stage: LearningStage
    learner_message: str
    language: str = "English"

    module_id: str | None = None
    subtopic_id: str | None = None
    learning_objective_id: str | None = None
    gym_id: str | None = None
    situation_id: str | None = None
    assessment_id: str | None = None

    # True while a formal assessment is active (restricts hints/tools).
    assessment_active: bool = False


class TeacherBoardBlock(AppModel):
    kind: Literal["kicker", "title", "note", "rule", "eq", "code", "bullets", "facts"]
    text: str | None = None
    items: list[Any] = Field(default_factory=list)


class TeacherResponse(AppModel):
    text: str
    display_text: str | None = None
    board: list[TeacherBoardBlock] = Field(default_factory=list)
    ui_action: UIAction | None = None
    question: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class TeacherDraft(AppModel):
    """Flat structured output the model produces; validated into TeacherResponse."""

    text: str
    display_text: str | None = None
    board: list[TeacherBoardBlock] = Field(default_factory=list)
    tool_id: str | None = None
    tool_action: Literal["open", "update", "close"] | None = None
    tool_config: dict[str, Any] | None = None
    tool_reason: str | None = None
    question: str | None = None


class LessonBlockDraft(AppModel):
    """A board block in a generated lesson."""

    kind: Literal[
        "kicker", "title", "note", "rule", "eq", "code", "bullets", "facts", "phrase"
    ]
    text: str | None = None
    # ``bullets`` uses list[str]; ``facts`` uses list[{label, value}].
    items: list[Any] = Field(default_factory=list)
    # ``phrase`` blocks show the target-language phrase in native script,
    # its romanization, and the English meaning side by side.
    kn: str | None = None
    roman: str | None = None
    en: str | None = None


class LessonSegmentDraft(AppModel):
    sage: str
    blocks: list[LessonBlockDraft] = Field(default_factory=list)


class LessonDraft(AppModel):
    """A generated live lesson (segments of Sage speech + board blocks)."""

    title: str
    module_tag: str = ""
    segments: list[LessonSegmentDraft] = Field(default_factory=list)


class ModuleTestQuestionDraft(AppModel):
    """One question in a generated module test.

    ``kind`` selects the learner-facing tool:
    - ``choice``  -> multiple-choice options
    - ``type``    -> short text / fill-in-the-blank
    - ``numeric`` -> numeric answer (maths)
    - ``code``    -> code editor (coding)
    - ``speech``  -> spoken answer (public speaking)
    """

    kind: Literal["choice", "type", "numeric", "code", "speech"]
    prompt: str
    helper: str | None = None
    # choice
    options: list[str] = Field(default_factory=list)
    # Romanization for each option (same order as ``options``), for language tests.
    option_romans: list[str] = Field(default_factory=list)
    answer_index: int | None = None
    # type / numeric
    answers: list[str] = Field(default_factory=list)
    # Romanized variants accepted alongside native-script answers.
    answer_romans: list[str] = Field(default_factory=list)
    placeholder: str | None = None
    expected_value: float | None = None
    tolerance: float = 0.0
    # code
    starter_code: str | None = None
    language: str | None = None
    # speech
    sample_answer: str | None = None


class ModuleTestDraft(AppModel):
    """A generated module test for the learner's current module."""

    title: str
    module_tag: str = ""
    questions: list[ModuleTestQuestionDraft] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Evaluator
# ---------------------------------------------------------------------------


class EvaluatorInput(AppModel):
    user_id: str
    attempt_id: str
    assessment_id: str
    stage: Literal["baseline", "academy", "gym", "championship"]
    deterministic_evidence: list[dict[str, Any]] = Field(default_factory=list)


class EvaluatorOutput(AppModel):
    scorecard: ScoreCard
    notes: str = ""


class EvaluatorDraft(AppModel):
    """Flat structured output the model produces; validated into a ScoreCard."""

    total_score: float
    max_score: float
    percentage: float
    verdict: Literal["pass", "fail", "partial"]
    dimension_scores: dict[str, float] = Field(default_factory=dict)
    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)
    # Entries may be objects or plain strings; coerced in the Evaluator.
    mistakes: list[Any] = Field(default_factory=list)
    evidence: list[Any] = Field(default_factory=list)
    remarks: str = ""
    improvement_suggestions: list[str] = Field(default_factory=list)

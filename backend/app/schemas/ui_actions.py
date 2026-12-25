"""Validated learner-facing UI tool contracts.

These are integration-only schemas. They are NOT part of the canonical learner
memory model. The LLM may only select a registered ``tool_id`` and supply a
validated ``config``; it may never emit React, HTML, CSS or executable code.

The config shapes mirror the existing frontend components:
- ``lesson.graph``  -> ``LessonToolPanel`` -> ``GraphTool`` / ``QuadraticPlot``
- ``lesson.solve``  -> ``LessonToolPanel`` -> ``SolveTool``
- ``lesson.code``   -> ``LessonToolPanel`` -> ``CodeTool``
- ``lesson.trace``  -> ``LessonToolPanel`` -> ``TraceTool``
- ``studio.maths``  -> ``MathsStudio``
- ``studio.coding`` -> ``CodingStudio``
- ``gym.kannada_round`` / ``gym.maths_activity`` / ``gym.coding_activity``
- ``assessment.academy_module_test`` -> ``ModuleTest``
"""

from typing import Annotated, Literal, Union

from pydantic import Field, TypeAdapter, model_validator

from app.schemas.memory import AppModel

UIActionType = Literal["open", "update", "close"]

CodingLanguage = Literal["python", "javascript"]

# Finite allow-list of stable capability IDs mapped to existing components.
ToolId = Literal[
    "lesson.graph",
    "lesson.solve",
    "lesson.code",
    "lesson.trace",
    "studio.maths",
    "studio.coding",
    "gym.kannada_round",
    "gym.maths_activity",
    "gym.coding_activity",
    "gym.public_speaking_round",
    "assessment.academy_module_test",
]


# ---------------------------------------------------------------------------
# Tool-specific configuration models
# ---------------------------------------------------------------------------


class GraphToolConfig(AppModel):
    """Matches ``LessonTool`` variant ``{ kind: 'graph' }``."""

    a: float
    b: float
    c: float
    editable: bool = False
    caption: str | None = None


class SolveToolConfig(AppModel):
    """Matches ``LessonTool`` variant ``{ kind: 'solve' }``."""

    revealed: int = Field(ge=0, le=4)
    caption: str | None = None


class CodeToolConfig(AppModel):
    """Matches ``LessonTool`` variant ``{ kind: 'code' }``."""

    language: CodingLanguage
    code: str
    focus: list[int] | None = None
    output: str | None = None
    output_visible: bool = False
    caption: str | None = None


class TraceToolConfig(AppModel):
    """Matches ``LessonTool`` variant ``{ kind: 'trace' }``."""

    columns: list[str]
    rows: list[list[str]]
    caption: str | None = None


class MathsStudioConfig(AppModel):
    """Settings for the larger ``MathsStudio`` workspace."""

    task_title: str | None = None
    prompt: str | None = None
    show_graph: bool = True
    show_equations: bool = True


class CodingStudioConfig(AppModel):
    """Settings for the larger ``CodingStudio`` workspace."""

    language: CodingLanguage = "python"
    prompt: str | None = None
    starter_code: str | None = None
    show_preview: bool = True


class GymRoundConfig(AppModel):
    """Settings for the conversational ``GymRoundView`` (NPC/situation) flow."""

    situation_id: str
    npc_name: str | None = None
    opening_line: str | None = None
    time_limit_seconds: int | None = Field(default=None, ge=0)


class MathsActivityConfig(AppModel):
    """Settings for ``MathsActivity``."""

    situation_id: str
    task_title: str | None = None
    prompt: str | None = None


class CodingActivityConfig(AppModel):
    """Settings for ``CodingActivity``."""

    situation_id: str
    language: CodingLanguage = "python"
    prompt: str | None = None


class AcademyModuleTestConfig(AppModel):
    """Settings for the Academy ``ModuleTest`` interface."""

    assessment_id: str
    module_id: str | None = None


class PublicSpeakingRoundConfig(AppModel):
    """Settings for the public-speaking ``GymRoundView`` (speech) flow."""

    situation_id: str
    audience_name: str | None = None
    opening_line: str | None = None
    time_limit_seconds: int | None = Field(default=None, ge=0)


# ---------------------------------------------------------------------------
# Action variants (discriminated on tool_id)
# ---------------------------------------------------------------------------


class _UIActionBase(AppModel):
    action: UIActionType
    reason: str | None = None
    session_id: str | None = None
    correlation_id: str | None = None

    @model_validator(mode="after")
    def _require_config_when_opening(self):
        if self.action in ("open", "update") and getattr(self, "config", None) is None:
            raise ValueError(f"config is required when action is '{self.action}'")
        return self


class LessonGraphAction(_UIActionBase):
    tool_id: Literal["lesson.graph"] = "lesson.graph"
    config: GraphToolConfig | None = None


class LessonSolveAction(_UIActionBase):
    tool_id: Literal["lesson.solve"] = "lesson.solve"
    config: SolveToolConfig | None = None


class LessonCodeAction(_UIActionBase):
    tool_id: Literal["lesson.code"] = "lesson.code"
    config: CodeToolConfig | None = None


class LessonTraceAction(_UIActionBase):
    tool_id: Literal["lesson.trace"] = "lesson.trace"
    config: TraceToolConfig | None = None


class StudioMathsAction(_UIActionBase):
    tool_id: Literal["studio.maths"] = "studio.maths"
    config: MathsStudioConfig | None = None


class StudioCodingAction(_UIActionBase):
    tool_id: Literal["studio.coding"] = "studio.coding"
    config: CodingStudioConfig | None = None


class GymKannadaRoundAction(_UIActionBase):
    tool_id: Literal["gym.kannada_round"] = "gym.kannada_round"
    config: GymRoundConfig | None = None


class GymMathsActivityAction(_UIActionBase):
    tool_id: Literal["gym.maths_activity"] = "gym.maths_activity"
    config: MathsActivityConfig | None = None


class GymCodingActivityAction(_UIActionBase):
    tool_id: Literal["gym.coding_activity"] = "gym.coding_activity"
    config: CodingActivityConfig | None = None


class AssessmentAcademyModuleTestAction(_UIActionBase):
    tool_id: Literal["assessment.academy_module_test"] = "assessment.academy_module_test"
    config: AcademyModuleTestConfig | None = None


class GymPublicSpeakingRoundAction(_UIActionBase):
    tool_id: Literal["gym.public_speaking_round"] = "gym.public_speaking_round"
    config: PublicSpeakingRoundConfig | None = None


UIAction = Annotated[
    Union[
        LessonGraphAction,
        LessonSolveAction,
        LessonCodeAction,
        LessonTraceAction,
        StudioMathsAction,
        StudioCodingAction,
        GymKannadaRoundAction,
        GymMathsActivityAction,
        GymCodingActivityAction,
        GymPublicSpeakingRoundAction,
        AssessmentAcademyModuleTestAction,
    ],
    Field(discriminator="tool_id"),
]

# TypeAdapter for validating raw dicts against the discriminated union.
ui_action_adapter: TypeAdapter[UIAction] = TypeAdapter(UIAction)

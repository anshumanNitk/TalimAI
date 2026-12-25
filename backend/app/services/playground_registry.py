"""Playground / learner-facing tool registry.

Describes every supported frontend capability the Teacher may request. The LLM
chooses *whether* and *which* tool to use from the contextual list returned
here; the backend validates the choice against domain, stage and assessment
policy before returning a typed ``UIAction``.

Only capabilities that really exist in the supplied frontend are registered.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from app.schemas.ui_actions import (
    AcademyModuleTestConfig,
    CodeToolConfig,
    CodingActivityConfig,
    CodingStudioConfig,
    GraphToolConfig,
    GymRoundConfig,
    MathsActivityConfig,
    MathsStudioConfig,
    PublicSpeakingRoundConfig,
    SolveToolConfig,
    TraceToolConfig,
    UIAction,
    ui_action_adapter,
)

ALL_DOMAINS = frozenset({"language", "public_speaking", "mathematics", "coding"})
TEACHING_STAGES = frozenset({"academy", "gym", "championship"})


class ToolNotAllowedError(ValueError):
    """Raised when a requested UI action is not permitted in this context."""


@dataclass(frozen=True)
class Capability:
    tool_id: str
    description: str
    domains: frozenset[str]
    allowed_stages: frozenset[str]
    config_model: type[BaseModel]
    assessment_allowed: bool
    frontend_component: str
    constraints: tuple[str, ...] = ()


_REGISTRY: dict[str, Capability] = {
    "lesson.graph": Capability(
        tool_id="lesson.graph",
        description=(
            "Interactive quadratic graph with a, b, c coefficient sliders. "
            "Use to show how coefficients shape a parabola, its turning point and roots."
        ),
        domains=frozenset({"mathematics"}),
        allowed_stages=TEACHING_STAGES,
        config_model=GraphToolConfig,
        assessment_allowed=True,
        frontend_component="LessonToolPanel > GraphTool / QuadraticPlot",
        constraints=("a, b, c are numbers; editable toggles sliders",),
    ),
    "lesson.solve": Capability(
        tool_id="lesson.solve",
        description=(
            "Step-by-step equation solution reveal. Use to walk through solving a "
            "system of equations one step at a time."
        ),
        domains=frozenset({"mathematics"}),
        allowed_stages=TEACHING_STAGES,
        config_model=SolveToolConfig,
        assessment_allowed=True,
        frontend_component="LessonToolPanel > SolveTool",
        constraints=("revealed is 0..4",),
    ),
    "lesson.code": Capability(
        tool_id="lesson.code",
        description=(
            "Syntax-highlighted code panel with optional sample output. Use to show "
            "a code snippet or trace a loop."
        ),
        domains=frozenset({"coding"}),
        allowed_stages=TEACHING_STAGES,
        config_model=CodeToolConfig,
        assessment_allowed=True,
        frontend_component="LessonToolPanel > CodeTool",
        constraints=("language is python or javascript",),
    ),
    "lesson.trace": Capability(
        tool_id="lesson.trace",
        description=(
            "Trace table showing variable values across steps. Use to teach variable "
            "updates and loop iterations."
        ),
        domains=frozenset({"coding", "mathematics"}),
        allowed_stages=TEACHING_STAGES,
        config_model=TraceToolConfig,
        assessment_allowed=True,
        frontend_component="LessonToolPanel > TraceTool",
        constraints=("columns and rows are string grids",),
    ),
    "studio.maths": Capability(
        tool_id="studio.maths",
        description=(
            "Larger maths workspace with graph and equation exercises. Use for "
            "extended maths practice."
        ),
        domains=frozenset({"mathematics"}),
        allowed_stages=TEACHING_STAGES,
        config_model=MathsStudioConfig,
        assessment_allowed=True,
        frontend_component="MathsStudio",
    ),
    "studio.coding": Capability(
        tool_id="studio.coding",
        description=(
            "Larger coding workspace with language selection, editor input and sample "
            "preview. Use for a real code-writing activity."
        ),
        domains=frozenset({"coding"}),
        allowed_stages=TEACHING_STAGES,
        config_model=CodingStudioConfig,
        assessment_allowed=True,
        frontend_component="CodingStudio",
        constraints=("sample preview is a demo/static check, not real execution",),
    ),
    "gym.kannada_round": Capability(
        tool_id="gym.kannada_round",
        description=(
            "Conversational Gym round with an NPC, typed or voice interaction, timer "
            "and scorecard. Use for a Kannada language situation."
        ),
        domains=frozenset({"language"}),
        allowed_stages=frozenset({"gym"}),
        config_model=GymRoundConfig,
        assessment_allowed=True,
        frontend_component="GymRoundView",
    ),
    "gym.maths_activity": Capability(
        tool_id="gym.maths_activity",
        description="Interactive maths Gym activity. Use for a practical maths challenge.",
        domains=frozenset({"mathematics"}),
        allowed_stages=frozenset({"gym"}),
        config_model=MathsActivityConfig,
        assessment_allowed=True,
        frontend_component="MathsActivity",
    ),
    "gym.coding_activity": Capability(
        tool_id="gym.coding_activity",
        description="Interactive coding Gym activity. Use for a practical coding challenge.",
        domains=frozenset({"coding"}),
        allowed_stages=frozenset({"gym"}),
        config_model=CodingActivityConfig,
        assessment_allowed=True,
        frontend_component="CodingActivity",
    ),
    "gym.public_speaking_round": Capability(
        tool_id="gym.public_speaking_round",
        description=(
            "Conversational public-speaking Gym round with an audience/NPC, typed or "
            "voice interaction, timer and scorecard. Use for a speaking situation."
        ),
        domains=frozenset({"public_speaking"}),
        allowed_stages=frozenset({"gym"}),
        config_model=PublicSpeakingRoundConfig,
        assessment_allowed=True,
        frontend_component="GymRoundView (public speaking)",
    ),
    "assessment.academy_module_test": Capability(
        tool_id="assessment.academy_module_test",
        description=(
            "Academy module-test interface. Use to open a formal Academy test for a "
            "module. Separate from Gym challenges."
        ),
        domains=ALL_DOMAINS,
        allowed_stages=frozenset({"academy"}),
        config_model=AcademyModuleTestConfig,
        assessment_allowed=True,
        frontend_component="ModuleTest",
    ),
}


def all_capabilities() -> list[Capability]:
    return list(_REGISTRY.values())


def get_capability(tool_id: str) -> Capability | None:
    return _REGISTRY.get(tool_id)


def available_capabilities(
    *,
    domain: str,
    stage: str,
    assessment_active: bool = False,
    allowed_tool_ids: set[str] | None = None,
) -> list[Capability]:
    """Return capabilities permitted for this domain/stage/assessment context."""
    result: list[Capability] = []
    for cap in _REGISTRY.values():
        if domain not in cap.domains:
            continue
        if stage not in cap.allowed_stages:
            continue
        if assessment_active and not cap.assessment_allowed:
            continue
        if allowed_tool_ids is not None and cap.tool_id not in allowed_tool_ids:
            continue
        result.append(cap)
    return result


def describe_for_prompt(
    *,
    domain: str,
    stage: str,
    assessment_active: bool = False,
    allowed_tool_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    """Compact capability descriptions to give the model (no component internals)."""
    return [
        {
            "tool_id": cap.tool_id,
            "description": cap.description,
            "config_fields": sorted(cap.config_model.model_fields.keys()),
        }
        for cap in available_capabilities(
            domain=domain,
            stage=stage,
            assessment_active=assessment_active,
            allowed_tool_ids=allowed_tool_ids,
        )
    ]


def validate_ui_action(
    raw: dict[str, Any],
    *,
    domain: str,
    stage: str,
    assessment_active: bool = False,
    allowed_tool_ids: set[str] | None = None,
) -> UIAction:
    """Validate a raw UI action against the registry and current context.

    Raises ``ToolNotAllowedError`` if the tool is unknown or not permitted.
    """
    try:
        action = ui_action_adapter.validate_python(raw)
    except Exception as exc:  # pydantic ValidationError
        raise ToolNotAllowedError(f"Invalid UI action: {exc}") from exc

    cap = get_capability(action.tool_id)
    if cap is None:
        raise ToolNotAllowedError(f"Unknown tool_id: {action.tool_id}")

    # Closing a registered tool is always allowed.
    if action.action == "close":
        return action

    if domain not in cap.domains:
        raise ToolNotAllowedError(
            f"Tool '{action.tool_id}' is not available for domain '{domain}'."
        )
    if stage not in cap.allowed_stages:
        raise ToolNotAllowedError(
            f"Tool '{action.tool_id}' is not allowed in stage '{stage}'."
        )
    if assessment_active and not cap.assessment_allowed:
        raise ToolNotAllowedError(
            f"Tool '{action.tool_id}' is not allowed during an assessment."
        )
    if allowed_tool_ids is not None and action.tool_id not in allowed_tool_ids:
        raise ToolNotAllowedError(
            f"Tool '{action.tool_id}' is not in the allowed tools for this assessment."
        )
    return action

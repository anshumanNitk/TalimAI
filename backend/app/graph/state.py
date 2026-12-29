"""Graph state for the Talim orchestration workflow.

The state is a plain TypedDict passed between nodes. It carries the trusted
learner identity, the event to handle, and the structured result. LangGraph
checkpoints are separate from PostgreSQL learner memory.
"""

from __future__ import annotations

from typing import Any, Literal, TypedDict

EventType = Literal["plan", "teacher_turn", "assessment_submitted"]

MAX_TOOL_ITERATIONS = 3


class GraphState(TypedDict, total=False):
    # -- input ------------------------------------------------------------
    event: EventType
    user_id: str
    session_id: str

    # Teacher turn payload
    learner_message: str
    language: str
    stage: str
    module_id: str | None
    subtopic_id: str | None
    learning_objective_id: str | None
    gym_id: str | None
    situation_id: str | None
    assessment_id: str | None
    assessment_active: bool
    allowed_tool_ids: list[str] | None

    # Learning Designer payload
    domain: str
    topic: str
    goal: str
    original_problem_id: str | None
    original_problem_description: str | None
    experience_level: str | None
    preferred_language: str | None
    replace_existing: bool

    # Evaluator payload
    attempt_id: str

    # -- loaded context ---------------------------------------------------
    trusted_user_id: str
    persona: dict[str, Any] | None
    teacher_config: dict[str, Any] | None
    original_problem: dict[str, Any] | None
    curriculum: dict[str, Any] | None
    state_snapshot: dict[str, Any] | None

    # -- control ----------------------------------------------------------
    tool_iterations: int
    tool_result: dict[str, Any] | None

    # -- output -----------------------------------------------------------
    response: dict[str, Any] | None
    error: str | None

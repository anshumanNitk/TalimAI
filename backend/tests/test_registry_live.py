"""Step 6 live checks: model chooses no tool vs. a tool from the registry."""

import json
from typing import Literal

import pytest
from pydantic import BaseModel

from app.services.playground_registry import describe_for_prompt
from app.services.sarvam_service import SarvamService


class ToolChoice(BaseModel):
    tool_id: Literal["lesson.graph", "lesson.solve", "studio.maths"] | None
    reason: str


def _system_prompt(domain: str, stage: str) -> str:
    caps = describe_for_prompt(domain=domain, stage=stage)
    return (
        "You are Sage, a teacher. Optionally request ONE learner-facing UI tool "
        "from the registry, or none if a tool would not help. "
        "Set tool_id to null when no tool is needed. "
        f"Available tools: {json.dumps(caps)}"
    )


@pytest.mark.live
def test_model_requests_no_tool_for_plain_explanation():
    svc = SarvamService()
    result = svc.invoke_structured(
        [
            ("system", _system_prompt("mathematics", "academy")),
            (
                "human",
                "In plain words, what does the word 'quadratic' mean? "
                "I only want a short verbal explanation, no graph.",
            ),
        ],
        ToolChoice,
        max_tokens=2048,
    )
    assert result.tool_id is None


@pytest.mark.live
def test_model_requests_graph_tool_when_helpful():
    svc = SarvamService()
    result = svc.invoke_structured(
        [
            ("system", _system_prompt("mathematics", "academy")),
            (
                "human",
                "Show me how changing the coefficient 'a' flips the parabola. "
                "I want to see the curve change.",
            ),
        ],
        ToolChoice,
        max_tokens=2048,
    )
    assert result.tool_id == "lesson.graph"

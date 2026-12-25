"""Step 6 checks: playground/tool registry and contextual validation."""

import pytest

from app.services.playground_registry import (
    ToolNotAllowedError,
    all_capabilities,
    available_capabilities,
    describe_for_prompt,
    get_capability,
    validate_ui_action,
)


def test_registry_contains_existing_frontend_capabilities():
    ids = {c.tool_id for c in all_capabilities()}
    assert {
        "lesson.graph",
        "lesson.solve",
        "lesson.code",
        "lesson.trace",
        "studio.maths",
        "studio.coding",
        "gym.kannada_round",
        "gym.maths_activity",
        "gym.coding_activity",
        "assessment.academy_module_test",
    } <= ids
    # Public-speaking capability is registered now that the frontend track exists.
    assert "gym.public_speaking_round" in ids


def test_available_capabilities_by_domain_and_stage():
    maths_academy = {
        c.tool_id
        for c in available_capabilities(domain="mathematics", stage="academy")
    }
    assert "lesson.graph" in maths_academy
    assert "studio.maths" in maths_academy
    assert "gym.maths_activity" not in maths_academy  # gym-only
    assert "lesson.code" not in maths_academy  # coding-only

    coding_gym = {
        c.tool_id for c in available_capabilities(domain="coding", stage="gym")
    }
    assert "gym.coding_activity" in coding_gym
    assert "lesson.code" in coding_gym

    language_gym = {
        c.tool_id for c in available_capabilities(domain="language", stage="gym")
    }
    assert "gym.kannada_round" in language_gym


def test_describe_for_prompt_is_compact():
    described = describe_for_prompt(domain="mathematics", stage="academy")
    assert described
    for item in described:
        assert set(item) == {"tool_id", "description", "config_fields"}


def test_validate_valid_action():
    action = validate_ui_action(
        {
            "tool_id": "lesson.graph",
            "action": "open",
            "config": {"a": 1, "b": 0, "c": -4, "editable": True},
        },
        domain="mathematics",
        stage="academy",
    )
    assert action.tool_id == "lesson.graph"


def test_unknown_tool_rejected():
    with pytest.raises(ToolNotAllowedError):
        validate_ui_action(
            {"tool_id": "lesson.arbitrary", "action": "open", "config": {}},
            domain="mathematics",
            stage="academy",
        )


def test_malformed_config_rejected():
    with pytest.raises(ToolNotAllowedError):
        validate_ui_action(
            {"tool_id": "lesson.graph", "action": "open", "config": {"a": "x"}},
            domain="mathematics",
            stage="academy",
        )


def test_wrong_domain_blocked():
    with pytest.raises(ToolNotAllowedError):
        validate_ui_action(
            {
                "tool_id": "lesson.code",
                "action": "open",
                "config": {"language": "python", "code": "print(1)"},
            },
            domain="mathematics",
            stage="academy",
        )


def test_wrong_stage_blocked():
    with pytest.raises(ToolNotAllowedError):
        validate_ui_action(
            {
                "tool_id": "gym.maths_activity",
                "action": "open",
                "config": {"situation_id": "s1"},
            },
            domain="mathematics",
            stage="academy",
        )


def test_assessment_policy_blocks_disallowed_tool():
    # Simulate an assessment whose allowed tools exclude lesson.graph.
    with pytest.raises(ToolNotAllowedError):
        validate_ui_action(
            {
                "tool_id": "lesson.graph",
                "action": "open",
                "config": {"a": 1, "b": 0, "c": -4},
            },
            domain="mathematics",
            stage="academy",
            assessment_active=True,
            allowed_tool_ids={"lesson.solve"},
        )


def test_close_always_allowed():
    action = validate_ui_action(
        {"tool_id": "lesson.graph", "action": "close"},
        domain="mathematics",
        stage="academy",
    )
    assert action.action == "close"


def test_capability_lookup():
    cap = get_capability("studio.coding")
    assert cap is not None
    assert cap.frontend_component == "CodingStudio"
    assert "demo/static" in " ".join(cap.constraints)

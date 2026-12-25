"""Step 2 checks: canonical memory models + integration schemas."""

import pytest
from pydantic import ValidationError

from app.schemas import memory as m
from app.schemas.agent_io import (
    EvaluatorInput,
    LearningDesignerInput,
    TeacherResponse,
    TeacherTurnInput,
)
from app.schemas.api_requests import OnboardingProfileRequest
from app.schemas.ui_actions import (
    GraphToolConfig,
    LessonGraphAction,
    ui_action_adapter,
)


def test_import_all_models():
    names = [
        "UserPersona", "OriginalProblem", "TeacherMemory", "LearningObjective",
        "SubTopic", "Module", "Curriculum", "RubricCriterion", "AssessmentItem",
        "Assessment", "PlaygroundConfig", "Situation", "GymDefinition",
        "AnswerRecord", "Mistake", "EvidenceItem", "ScoreCard",
        "AssessmentAttempt", "MasteryProgress", "Misconception", "Doubt",
        "ConversationMessage", "BadgeDefinition", "BadgeAward", "GymProgress",
        "ChampionshipMemory", "LearningEvent", "PlaygroundRuntimeState",
        "StateMemory", "LearnerMemory",
    ]
    for name in names:
        assert hasattr(m, name), f"missing {name}"


def test_persona_valid_and_serialises():
    p = m.UserPersona(
        user_id="u1",
        name="Asha",
        learning_domain="mathematics",
        learning_topic="quadratics",
        description="I want to read graphs",
    )
    data = p.model_dump(mode="json")
    assert data["learning_domain"] == "mathematics"
    assert data["description"] == "I want to read graphs"


def test_invalid_domain_rejected():
    with pytest.raises(ValidationError):
        m.UserPersona(
            user_id="u1",
            name="Asha",
            learning_domain="cooking",  # not in Domain
            learning_topic="x",
        )


def test_unexpected_field_rejected():
    with pytest.raises(ValidationError):
        m.UserPersona(
            user_id="u1",
            name="Asha",
            learning_domain="coding",
            learning_topic="loops",
            not_a_field="nope",
        )


def test_curriculum_nested_roundtrip():
    obj = m.LearningObjective(description="Read a quadratic graph")
    sub = m.SubTopic(name="Graphs", description="d", learning_objectives=[obj])
    mod = m.Module(name="M1", description="d", order=1, subtopic_ids=[sub.id])
    cur = m.Curriculum(
        domain="mathematics",
        topic="quadratics",
        goal="read graphs",
        modules=[mod],
        subtopics=[sub],
    )
    data = cur.model_dump(mode="json")
    restored = m.Curriculum.model_validate(data)
    assert restored.subtopics[0].learning_objectives[0].description == "Read a quadratic graph"


def test_assessment_and_attempt_stage():
    a = m.Assessment(title="T", stage="academy", pass_score=0.6)
    att = m.AssessmentAttempt(
        user_id="u1", assessment_id=a.id, stage="academy"
    )
    assert att.status == "in_progress"
    assert att.stage == "academy"


def test_scorecard_verdict_enum():
    sc = m.ScoreCard(
        assessment_id="a1", attempt_id="t1",
        total_score=8, max_score=10, percentage=80, verdict="pass",
    )
    assert sc.verdict == "pass"
    with pytest.raises(ValidationError):
        m.ScoreCard(
            assessment_id="a1", attempt_id="t1",
            total_score=8, max_score=10, percentage=80, verdict="great",
        )


def test_ui_action_discriminated_union():
    action = ui_action_adapter.validate_python(
        {
            "tool_id": "lesson.graph",
            "action": "open",
            "config": {"a": 1, "b": 0, "c": -4, "editable": True},
            "reason": "show the curve",
        }
    )
    assert isinstance(action, LessonGraphAction)
    assert isinstance(action.config, GraphToolConfig)


def test_ui_action_unknown_tool_rejected():
    with pytest.raises(ValidationError):
        ui_action_adapter.validate_python(
            {"tool_id": "lesson.arbitrary", "action": "open", "config": {}}
        )


def test_ui_action_requires_config_when_open():
    with pytest.raises(ValidationError):
        ui_action_adapter.validate_python({"tool_id": "lesson.graph", "action": "open"})


def test_ui_action_close_without_config_ok():
    action = ui_action_adapter.validate_python({"tool_id": "lesson.graph", "action": "close"})
    assert action.action == "close"


def test_teacher_response_no_tool_allowed():
    resp = TeacherResponse(text="Here is an explanation.")
    assert resp.ui_action is None


def test_onboarding_request_free_form():
    req = OnboardingProfileRequest(
        name="Asha",
        track="public_speaking",
        description="I freeze in meetings",
        original_problem="I need to present to my team every Friday",
    )
    assert req.original_problem.startswith("I need to present")


def test_agent_io_inputs():
    ld = LearningDesignerInput(
        user_id="u1", domain="coding", topic="loops", goal="write loops"
    )
    assert ld.domain == "coding"
    tt = TeacherTurnInput(
        user_id="u1", session_id="s1", stage="academy", learner_message="why?"
    )
    assert tt.stage == "academy"
    ev = EvaluatorInput(
        user_id="u1", attempt_id="t1", assessment_id="a1", stage="gym"
    )
    assert ev.stage == "gym"

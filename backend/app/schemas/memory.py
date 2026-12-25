"""Canonical learner memory models.

Copied verbatim from ``learner_memory_architecture.md``. Do not rename, remove
or casually add fields here; this module is the source of truth for learner
memory. Integration-only contracts live in separate modules.
"""

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field


def new_id() -> str:
    return str(uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AppModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        validate_assignment=True
    )


Domain = Literal[
    "language",
    "public_speaking",
    "mathematics",
    "coding"
]

LearningStage = Literal[
    "onboarding",
    "baseline",
    "academy",
    "gym",
    "championship",
    "completed"
]

Difficulty = Literal[
    "beginner",
    "intermediate",
    "advanced"
]

PlaygroundType = Literal[
    "math_numerical",
    "math_graphical",
    "coding_editor",
    "language_conversation",
    "language_sentence_builder",
    "public_speaking",
    "general"
]

AttemptStatus = Literal[
    "in_progress",
    "submitted",
    "evaluated",
    "abandoned"
]

Verdict = Literal[
    "pass",
    "fail",
    "partial"
]


# ---------------------------------------------------------------------------
# 2. User persona and original problem
# ---------------------------------------------------------------------------


class UserPersona(AppModel):
    user_id: str

    name: str
    age: int | None = None
    profession: str | None = None

    # User's own description from onboarding
    description: str = ""
    keywords: list[str] = Field(default_factory=list)

    # Store a reference to the selected avatar asset, not the image itself
    avatar_id: str | None = None

    learning_domain: Domain
    learning_topic: str

    goals: list[str] = Field(default_factory=list)
    motivation: str | None = None

    # Self-reported level; this is not the assessed proficiency
    experience_level: str | None = None

    preferred_language: str = "English"
    learning_preferences: list[str] = Field(default_factory=list)

    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class OriginalProblem(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    # Preserve the user's original words
    raw_description: str

    domain: Domain
    topic: str

    # Structured interpretation of the problem
    context: str | None = None
    desired_outcome: str
    constraints: list[str] = Field(default_factory=list)
    relevant_skills: list[str] = Field(default_factory=list)

    # References to the initial/baseline assessment
    baseline_assessment_id: str | None = None
    baseline_attempt_id: str | None = None

    created_at: datetime = Field(default_factory=utc_now)


# ---------------------------------------------------------------------------
# 3. Teacher configuration
# ---------------------------------------------------------------------------


class TeacherMemory(AppModel):
    teacher_id: str = "default_teacher"
    name: str

    language: str = "English"

    teaching_style: str = "Visual and interactive"

    pace: Literal["slow", "normal", "fast"] = "normal"
    explanation_depth: Literal["simple", "balanced", "detailed"] = "balanced"

    encouragement_level: Literal["low", "medium", "high"] = "medium"

    max_hints_per_question: int = 2
    reveal_solution_after_max_hints: bool = True

    # Optional learner-specific preferences
    preferred_examples: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 4. Curriculum and Academy
# ---------------------------------------------------------------------------


class LearningObjective(AppModel):
    id: str = Field(default_factory=new_id)
    description: str


class SubTopic(AppModel):
    id: str = Field(default_factory=new_id)
    name: str
    description: str

    prerequisites: list[str] = Field(default_factory=list)
    learning_objectives: list[LearningObjective] = Field(default_factory=list)

    recommended_playground: PlaygroundType = "general"


class Module(AppModel):
    id: str = Field(default_factory=new_id)
    name: str
    description: str

    order: int
    subtopic_ids: list[str] = Field(default_factory=list)


class Curriculum(AppModel):
    id: str = Field(default_factory=new_id)

    domain: Domain
    topic: str
    goal: str

    prerequisites: list[str] = Field(default_factory=list)

    modules: list[Module] = Field(default_factory=list)
    subtopics: list[SubTopic] = Field(default_factory=list)

    assessment_ids: list[str] = Field(default_factory=list)
    gym_ids: list[str] = Field(default_factory=list)

    # For example: minimum score and required objectives
    pass_criteria: dict[str, Any] = Field(default_factory=dict)

    created_at: datetime = Field(default_factory=utc_now)


# ---------------------------------------------------------------------------
# 5. Assessments and scoring criteria
# ---------------------------------------------------------------------------


class RubricCriterion(AppModel):
    id: str = Field(default_factory=new_id)
    name: str
    description: str

    weight: float
    max_score: float


class AssessmentItem(AppModel):
    id: str = Field(default_factory=new_id)

    prompt: str
    response_type: Literal[
        "text",
        "multiple_choice",
        "numeric",
        "code",
        "speech",
        "structured"
    ]

    learning_objective_ids: list[str] = Field(default_factory=list)
    max_score: float = 1.0

    # Private evaluation information; do not expose the expected answer
    # to the learner before the assessment is completed.
    evaluation_config: dict[str, Any] = Field(default_factory=dict)


class Assessment(AppModel):
    id: str = Field(default_factory=new_id)

    title: str
    stage: Literal[
        "baseline",
        "academy",
        "gym",
        "championship"
    ]

    instructions: str = ""

    items: list[AssessmentItem] = Field(default_factory=list)
    rubric: list[RubricCriterion] = Field(default_factory=list)

    pass_score: float
    max_hints: int = 2
    time_limit_seconds: int | None = None

    learning_objective_ids: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 6. Gyms, situations and playgrounds
# ---------------------------------------------------------------------------


class PlaygroundConfig(AppModel):
    template_id: str
    playground_type: PlaygroundType

    # Initial data for the selected playground template
    initial_data: dict[str, Any] = Field(default_factory=dict)

    # Template-specific settings, not executable UI code
    settings: dict[str, Any] = Field(default_factory=dict)


class Situation(AppModel):
    id: str = Field(default_factory=new_id)
    gym_id: str

    title: str
    description: str
    scenario: str
    task: str

    difficulty: Difficulty = "beginner"

    learning_objective_ids: list[str] = Field(default_factory=list)
    assessment_id: str

    playground: PlaygroundConfig


class GymDefinition(AppModel):
    id: str = Field(default_factory=new_id)

    title: str
    description: str
    order: int

    # Concepts that this Gym is intended to test
    learning_objective_ids: list[str] = Field(default_factory=list)

    situation_ids: list[str] = Field(default_factory=list)

    # A Gym can require earlier Gyms to be cleared
    prerequisite_gym_ids: list[str] = Field(default_factory=list)

    badge_id: str

    # Coordinates for placing this Gym on the RPG map
    map_position: dict[str, float] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# 7. Answers, attempts and scorecards
# ---------------------------------------------------------------------------


class AnswerRecord(AppModel):
    id: str = Field(default_factory=new_id)
    assessment_item_id: str

    response_type: str

    # Different playgrounds can send different response formats
    text_response: str | None = None
    structured_response: dict[str, Any] = Field(default_factory=dict)

    # References to code files, audio recordings, etc.
    artifact_ref: str | None = None

    hints_used: int = 0
    time_taken_seconds: int | None = None

    submitted_at: datetime = Field(default_factory=utc_now)


class Mistake(AppModel):
    id: str = Field(default_factory=new_id)

    learning_objective_id: str | None = None
    concept: str

    expected: str
    actual: str
    explanation: str

    error_type: Literal[
        "conceptual",
        "procedural",
        "calculation",
        "pattern_recognition",
        "misinterpretation",
        "syntax",
        "communication",
        "other"
    ]

    severity: Literal["low", "medium", "high"] = "medium"


class EvidenceItem(AppModel):
    id: str = Field(default_factory=new_id)

    criterion_id: str | None = None
    assessment_item_id: str | None = None

    description: str
    actual_evidence: str
    expected_evidence: str

    score: float
    max_score: float

    passed: bool


class ScoreCard(AppModel):
    id: str = Field(default_factory=new_id)

    assessment_id: str
    attempt_id: str

    total_score: float
    max_score: float
    percentage: float

    verdict: Verdict

    # E.g. correctness, reasoning, communication, etc.
    dimension_scores: dict[str, float] = Field(default_factory=dict)

    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)

    mistakes: list[Mistake] = Field(default_factory=list)
    evidence: list[EvidenceItem] = Field(default_factory=list)

    # References to recurring misconceptions, if identified
    misconception_ids: list[str] = Field(default_factory=list)

    remarks: str = ""
    improvement_suggestions: list[str] = Field(default_factory=list)

    hints_used: int = 0
    evaluated_at: datetime = Field(default_factory=utc_now)


class AssessmentAttempt(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    assessment_id: str
    stage: Literal[
        "baseline",
        "academy",
        "gym",
        "championship"
    ]

    gym_id: str | None = None
    situation_id: str | None = None

    status: AttemptStatus = "in_progress"

    answers: list[AnswerRecord] = Field(default_factory=list)

    start_time: datetime = Field(default_factory=utc_now)
    end_time: datetime | None = None

    hints_used: int = 0
    retries: int = 0

    correct_count: int = 0
    partial_count: int = 0
    wrong_count: int = 0

    duration_seconds: int | None = None

    scorecard_id: str | None = None
    passed: bool | None = None


# ---------------------------------------------------------------------------
# 8. Mastery and misconceptions
# ---------------------------------------------------------------------------


class MasteryProgress(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    learning_objective_id: str
    subtopic_id: str

    status: Literal[
        "not_started",
        "learning",
        "developing",
        "mastered"
    ] = "not_started"

    mastery_score: float = 0.0

    attempt_count: int = 0
    independent_passes: int = 0

    last_attempt_id: str | None = None
    last_assessed_at: datetime | None = None


class Misconception(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    learning_objective_id: str | None = None
    subtopic_id: str | None = None

    description: str
    misconception_type: str

    occurrence_count: int = 1

    evidence_attempt_ids: list[str] = Field(default_factory=list)

    status: Literal["active", "resolved"] = "active"

    first_seen_at: datetime = Field(default_factory=utc_now)
    last_seen_at: datetime = Field(default_factory=utc_now)
    resolved_at: datetime | None = None


# ---------------------------------------------------------------------------
# 9. Doubts and conversation history
# ---------------------------------------------------------------------------


class Doubt(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    question: str
    teacher_response: str | None = None

    learning_objective_id: str | None = None
    subtopic_id: str | None = None

    resolved: bool = False
    resolution_rating: int | None = None

    created_at: datetime = Field(default_factory=utc_now)
    resolved_at: datetime | None = None


class ConversationMessage(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str
    session_id: str

    role: Literal["user", "teacher", "system"]
    content: str

    learning_stage: LearningStage

    module_id: str | None = None
    subtopic_id: str | None = None
    gym_id: str | None = None
    situation_id: str | None = None

    # Optional reference to an audio recording or transcription asset
    audio_ref: str | None = None

    timestamp: datetime = Field(default_factory=utc_now)


# ---------------------------------------------------------------------------
# 10. Gym progression and badges
# ---------------------------------------------------------------------------


class BadgeDefinition(AppModel):
    id: str = Field(default_factory=new_id)

    name: str
    description: str
    image_id: str | None = None

    # The Gym or achievement that awards this badge
    gym_id: str | None = None


class BadgeAward(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str
    badge_id: str
    gym_id: str

    awarded_at: datetime = Field(default_factory=utc_now)

    # Evidence for why the badge was awarded
    scorecard_id: str


class GymProgress(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str
    gym_id: str

    status: Literal[
        "locked",
        "unlocked",
        "in_progress",
        "cleared"
    ] = "locked"

    attempt_count: int = 0

    latest_attempt_id: str | None = None
    best_scorecard_id: str | None = None

    badge_awarded: bool = False
    cleared_at: datetime | None = None


# ---------------------------------------------------------------------------
# 11. Championship
# ---------------------------------------------------------------------------


class ChampionshipMemory(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    original_problem_id: str

    unlocked: bool = False

    # The final challenge is represented by a Situation and Assessment
    challenge_situation_id: str | None = None
    assessment_id: str | None = None

    baseline_attempt_id: str | None = None
    final_attempt_id: str | None = None
    final_scorecard_id: str | None = None

    completed: bool = False
    completed_at: datetime | None = None

    # Store the comparison used in the final report
    comparison_summary: dict[str, Any] = Field(default_factory=dict)
    improvement_areas: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 12. Learning events
# ---------------------------------------------------------------------------


class LearningEvent(AppModel):
    id: str = Field(default_factory=new_id)
    user_id: str

    event_type: Literal[
        "onboarding_completed",
        "baseline_completed",
        "academy_started",
        "module_completed",
        "assessment_attempted",
        "assessment_passed",
        "assessment_failed",
        "doubt_raised",
        "misconception_identified",
        "misconception_resolved",
        "gym_unlocked",
        "gym_started",
        "gym_cleared",
        "badge_earned",
        "championship_unlocked",
        "championship_completed"
    ]

    module_id: str | None = None
    subtopic_id: str | None = None
    gym_id: str | None = None
    attempt_id: str | None = None

    details: dict[str, Any] = Field(default_factory=dict)

    timestamp: datetime = Field(default_factory=utc_now)


# ---------------------------------------------------------------------------
# 13. Active playground and StateMemory
# ---------------------------------------------------------------------------


class PlaygroundRuntimeState(AppModel):
    template_id: str
    playground_type: PlaygroundType

    # Current UI-specific state, such as graph values,
    # selected options, editor contents or conversation state
    state: dict[str, Any] = Field(default_factory=dict)

    # References to uploaded or generated files
    artifact_refs: list[str] = Field(default_factory=list)

    updated_at: datetime = Field(default_factory=utc_now)


class StateMemory(AppModel):
    user_id: str
    session_id: str

    current_stage: LearningStage = "onboarding"

    curriculum_id: str | None = None

    current_module_id: str | None = None
    current_subtopic_id: str | None = None

    current_assessment_id: str | None = None
    current_assessment_item_id: str | None = None
    current_attempt_id: str | None = None

    current_gym_id: str | None = None
    current_situation_id: str | None = None

    active_playground: PlaygroundRuntimeState | None = None

    # Counts for the current question, not lifetime totals
    current_question_hints_used: int = 0
    current_question_retries: int = 0

    session_started_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


# ---------------------------------------------------------------------------
# 14. Complete learner memory
# ---------------------------------------------------------------------------


class LearnerMemory(AppModel):
    # Identity and onboarding
    persona: UserPersona
    original_problem: OriginalProblem | None = None
    teacher: TeacherMemory

    # Learning plan and definitions
    curriculum: Curriculum | None = None
    assessments: list[Assessment] = Field(default_factory=list)
    gyms: list[GymDefinition] = Field(default_factory=list)
    situations: list[Situation] = Field(default_factory=list)
    badge_definitions: list[BadgeDefinition] = Field(default_factory=list)

    # Learning history and performance
    attempts: list[AssessmentAttempt] = Field(default_factory=list)
    scorecards: list[ScoreCard] = Field(default_factory=list)

    mastery_progress: list[MasteryProgress] = Field(default_factory=list)
    misconceptions: list[Misconception] = Field(default_factory=list)
    doubts: list[Doubt] = Field(default_factory=list)

    # RPG progression
    gym_progress: list[GymProgress] = Field(default_factory=list)
    badges_earned: list[BadgeAward] = Field(default_factory=list)

    # Final challenge
    championship: ChampionshipMemory | None = None

    # Current session snapshot
    state: StateMemory | None = None

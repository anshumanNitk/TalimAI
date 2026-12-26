"""Step 7 checks: Learning Designer validation, resolution, persistence, live."""

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.repositories import memory_repo as repo
from app.schemas.agent_io import LearningDesignerInput
from app.schemas.learning_plan_draft import (
    AssessmentDraft,
    AssessmentItemDraft,
    BadgeDraft,
    ChampionshipDraft,
    GymDraft,
    LearningPlanDraft,
    ModuleDraft,
    ObjectiveDraft,
    PlaygroundDraft,
    RubricDraft,
    SituationDraft,
    SubTopicDraft,
)
from app.services.learning_designer import LearningDesigner, LearningDesignerError


@pytest_asyncio.fixture
async def session():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as s:
        yield s
    await engine.dispose()


def _assessment(stage: str, title: str) -> AssessmentDraft:
    return AssessmentDraft(
        title=title,
        stage=stage,
        items=[
            AssessmentItemDraft(
                prompt="Q",
                response_type="text",
                objective_keys=["obj1"],
            )
        ],
        rubric=[
            RubricDraft(name="Correctness", description="d", weight=1, max_score=1)
        ],
        pass_score=0.6,
        objective_keys=["obj1"],
    )


def _situation(title: str, stage: str = "gym") -> SituationDraft:
    return SituationDraft(
        title=title,
        description="d",
        scenario="s",
        task="t",
        objective_keys=["obj1"],
        assessment=_assessment(stage, f"{title} assessment"),
        playground=PlaygroundDraft(
            template_id="graph_template", playground_type="math_graphical"
        ),
    )


def _sample_draft(domain: str = "mathematics") -> LearningPlanDraft:
    return LearningPlanDraft(
        domain=domain,
        topic="quadratics",
        goal="read graphs",
        objectives=[ObjectiveDraft(key="obj1", description="Read a quadratic graph")],
        subtopics=[
            SubTopicDraft(
                key="sub1",
                name="Graphs",
                description="d",
                objective_keys=["obj1"],
                recommended_playground="math_graphical",
            )
        ],
        modules=[
            ModuleDraft(key="mod1", name="M1", description="d", order=1, subtopic_keys=["sub1"])
        ],
        academy_assessments=[_assessment("academy", "Academy test")],
        gyms=[
            GymDraft(
                title="Graph Gym",
                description="d",
                order=1,
                objective_keys=["obj1"],
                prerequisite_gym_orders=[],
                badge=BadgeDraft(name="Graph badge", description="d"),
                situations=[_situation("Situation")],
            )
        ],
        championship=ChampionshipDraft(
            situation=_situation("Championship situation", stage="championship"),
        ),
    )


def _input(domain: str = "mathematics") -> LearningDesignerInput:
    return LearningDesignerInput(
        user_id="u1",
        domain=domain,
        topic="quadratics",
        goal="read graphs",
        original_problem_id="op1",
        original_problem_description="I need to read graphs at work",
    )


def test_build_plan_flattens_and_resolves():
    designer = LearningDesigner()
    plan = designer.build_plan(_input(), _sample_draft())

    assert plan.curriculum.domain == "mathematics"
    # academy + gym situation + championship = 3 assessments
    assert len(plan.assessments) == 3
    assert len(plan.gyms) == 1
    # gym situation + championship situation = 2
    assert len(plan.situations) == 2
    assert len(plan.badge_definitions) == 1

    gym = plan.gyms[0]
    assert gym.badge_id == plan.badge_definitions[0].id
    assert len(gym.situation_ids) == 1
    sit = plan.situations[0]
    assert sit.gym_id == gym.id
    assert sit.assessment_id in {a.id for a in plan.assessments}

    assert plan.championship is not None
    assert plan.championship.original_problem_id == "op1"
    assert plan.championship.challenge_situation_id == plan.situations[1].id
    assert plan.championship.assessment_id in {a.id for a in plan.assessments}

    assert set(plan.curriculum.assessment_ids) == {a.id for a in plan.assessments}
    assert plan.curriculum.gym_ids == [gym.id]


def test_unknown_objective_rejected():
    designer = LearningDesigner()
    draft = _sample_draft()
    draft.subtopics[0].objective_keys = ["missing"]
    with pytest.raises(LearningDesignerError):
        designer.build_plan(_input(), draft)


def test_unsupported_playground_rejected():
    designer = LearningDesigner()
    draft = _sample_draft()
    draft.gyms[0].situations[0].playground.playground_type = "language_sentence_builder"
    with pytest.raises(LearningDesignerError):
        designer.build_plan(_input(), draft)


def test_domain_mismatch_rejected():
    designer = LearningDesigner()
    draft = _sample_draft(domain="coding")
    with pytest.raises(LearningDesignerError):
        designer.build_plan(_input("mathematics"), draft)


def test_wrong_stage_rejected():
    designer = LearningDesigner()
    draft = _sample_draft()
    draft.gyms[0].situations[0].assessment.stage = "academy"
    with pytest.raises(LearningDesignerError):
        designer.build_plan(_input(), draft)


@pytest.mark.asyncio
async def test_persist_and_retrieve(session: AsyncSession):
    designer = LearningDesigner()
    plan = designer.build_plan(_input(), _sample_draft())
    await designer.persist(session, "u1", plan)
    await session.commit()

    loaded = await repo.get_latest_curriculum_for_user(session, "u1")
    assert loaded is not None
    assert loaded.id == plan.curriculum.id
    assert len(loaded.gym_ids) == 1

    kind, data = await repo.get_definition(session, plan.gyms[0].id)
    assert kind == "gym"
    assert data["title"] == "Graph Gym"

    champ = await repo.get_championship(session, "u1")
    assert champ is not None and champ.original_problem_id == "op1"


@pytest.mark.live
@pytest.mark.asyncio
@pytest.mark.parametrize(
    "domain,topic,goal",
    [
        ("mathematics", "quadratics", "read and sketch quadratic graphs"),
        ("coding", "loops", "write loops to process lists"),
        ("language", "kannada conversation", "hold a simple Kannada conversation"),
    ],
)
async def test_live_generate_and_validate(session: AsyncSession, domain, topic, goal):
    designer = LearningDesigner()
    inp = LearningDesignerInput(
        user_id="u1",
        domain=domain,
        topic=topic,
        goal=goal,
        original_problem_id="op1",
        original_problem_description=f"I need to handle a real situation in {topic}",
    )
    # The model is non-deterministic; retry once on a parse/validation failure.
    plan = None
    last_exc: Exception | None = None
    for _ in range(2):
        try:
            plan = await designer.run(session, inp)
            await session.commit()
            break
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            await session.rollback()
    assert plan is not None, f"learning designer failed twice: {last_exc}"

    assert plan.curriculum.domain == domain
    assert plan.curriculum.modules, "expected at least one module"
    assert plan.assessments, "expected assessments"
    asmt_ids = {a.id for a in plan.assessments}
    for sit in plan.situations:
        assert sit.assessment_id in asmt_ids
    if plan.championship is not None:
        assert plan.championship.original_problem_id == "op1"
    loaded = await repo.get_latest_curriculum_for_user(session, "u1")
    assert loaded is not None and loaded.id == plan.curriculum.id

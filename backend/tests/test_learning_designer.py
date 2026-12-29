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


def test_module_without_subtopics_gets_a_trackable_objective():
    draft = _sample_draft()
    draft.modules[0].subtopic_keys = []
    plan = LearningDesigner().build_plan(_input(), draft)
    module = plan.curriculum.modules[0]
    subtopic = next(sub for sub in plan.curriculum.subtopics if sub.id == module.subtopic_ids[0])
    assert subtopic.learning_objectives


@pytest.mark.parametrize("missing", ["modules", "gyms", "situations"])
def test_incomplete_plan_is_rejected_for_repair(missing):
    draft = _sample_draft()
    if missing == "modules":
        draft.modules = []
        draft.subtopics = []
    elif missing == "gyms":
        draft.gyms = []
    else:
        draft.gyms[0].situations = []
    with pytest.raises(LearningDesignerError):
        LearningDesigner().build_plan(_input(), draft)


@pytest.mark.asyncio
async def test_repair_adds_missing_gyms_before_persisting(session, monkeypatch):
    designer = LearningDesigner()
    incomplete = _sample_draft()
    incomplete.gyms = []
    monkeypatch.setattr(designer, "generate_draft", lambda inp: incomplete)
    monkeypatch.setattr(designer, "_repair_draft", lambda inp, draft, error: _sample_draft())
    plan = await designer.run(session, _input())
    assert plan.curriculum.modules
    assert plan.gyms and plan.gyms[0].situation_ids


@pytest.mark.asyncio
async def test_failed_replacement_rolls_back_previous_plan(session, monkeypatch):
    designer = LearningDesigner()
    original = designer.build_plan(_input(), _sample_draft())
    await designer.persist(session, "u1", original)
    await session.commit()
    monkeypatch.setattr(designer, "generate_draft", lambda inp: _sample_draft())
    monkeypatch.setattr(designer, "_repair_draft", lambda inp, draft, error: draft)

    async def failing_persist(*args):
        raise RuntimeError("database write failed")

    monkeypatch.setattr(designer, "persist", failing_persist)
    with pytest.raises(RuntimeError):
        await designer.run(session, _input().model_copy(update={"replace_existing": True}))
    await session.rollback()
    loaded = await repo.get_latest_curriculum_for_user(session, "u1")
    assert loaded and loaded.id == original.curriculum.id
    assert await repo.get_definition_for_user(session, "u1", original.gyms[0].id)


@pytest.mark.asyncio
async def test_successful_replacement_stores_new_modules_and_gyms_together(session, monkeypatch):
    designer = LearningDesigner()
    original = designer.build_plan(_input(), _sample_draft())
    await designer.persist(session, "u1", original)
    await session.commit()
    monkeypatch.setattr(designer, "generate_draft", lambda inp: _sample_draft())
    monkeypatch.setattr(designer, "_repair_draft", lambda inp, draft, error: draft)
    replacement = await designer.run(session, _input().model_copy(update={"replace_existing": True}))
    await session.commit()
    loaded = await repo.get_latest_curriculum_for_user(session, "u1")
    assert loaded and loaded.id == replacement.curriculum.id
    assert loaded.modules and loaded.gym_ids == [replacement.gyms[0].id]
    assert await repo.get_definition_for_user(session, "u1", replacement.gyms[0].id)
    assert await repo.get_definition_for_user(session, "u1", original.gyms[0].id) is None


@pytest.mark.asyncio
async def test_short_plan_is_expanded_without_fixed_counts(session, monkeypatch):
    designer = LearningDesigner()
    short = _sample_draft()
    expanded = short.model_copy(deep=True)
    expanded.modules.append(ModuleDraft(key="mod2", name="M2", description="Next", order=2, subtopic_keys=["sub1"]))
    for order in (2, 3):
        gym = expanded.gyms[0].model_copy(deep=True)
        gym.order = order
        gym.title = f"Gym {order}"
        expanded.gyms.append(gym)
    monkeypatch.setattr(designer, "generate_draft", lambda inp: short)
    calls = []

    def expand(inp, draft, error):
        calls.append(error)
        return expanded

    monkeypatch.setattr(designer, "_repair_draft", expand)

    plan = await designer.run(session, _input())
    assert len(calls) == 1
    assert len(plan.curriculum.modules) == 2
    assert len(plan.gyms) == 3
    assert len(plan.curriculum.gym_ids) == 3


@pytest.mark.asyncio
async def test_short_plan_kept_when_optional_expansion_fails(session, monkeypatch):
    designer = LearningDesigner()
    monkeypatch.setattr(designer, "generate_draft", lambda inp: _sample_draft())

    def fail_expansion(inp, draft, error):
        raise RuntimeError("model unavailable")

    monkeypatch.setattr(designer, "_repair_draft", fail_expansion)

    plan = await designer.run(session, _input())
    assert len(plan.curriculum.modules) == 1
    assert len(plan.gyms) == 1
    assert await repo.get_latest_curriculum_for_user(session, "u1")


@pytest.mark.asyncio
async def test_complete_multi_item_plan_does_not_need_expansion(session, monkeypatch):
    designer = LearningDesigner()
    draft = _sample_draft()
    draft.modules.append(ModuleDraft(key="mod2", name="M2", description="Next", order=2, subtopic_keys=["sub1"]))
    second_gym = draft.gyms[0].model_copy(deep=True)
    second_gym.order = 2
    draft.gyms.append(second_gym)
    monkeypatch.setattr(designer, "generate_draft", lambda inp: draft)
    calls = []

    def unexpected_expansion(*args):
        calls.append(args)
        return draft

    monkeypatch.setattr(designer, "_repair_draft", unexpected_expansion)

    plan = await designer.run(session, _input())
    assert calls == []
    assert len(plan.curriculum.modules) == 2
    assert len(plan.gyms) == 2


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

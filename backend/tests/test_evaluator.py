"""Step 9 checks: deterministic validators + Evaluator agent."""

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.evaluator import Evaluator, EvaluatorError
from app.db.base import Base
from app.db.session import make_engine, make_sessionmaker
from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.agent_io import EvaluatorDraft, EvaluatorInput
from app.services import validators


# ---------------------------------------------------------------------------
# Deterministic validator unit tests
# ---------------------------------------------------------------------------


def _item(response_type: str, config: dict, max_score: float = 1.0) -> m.AssessmentItem:
    return m.AssessmentItem(
        prompt="Q", response_type=response_type, evaluation_config=config, max_score=max_score
    )


def _answer(item: m.AssessmentItem, text=None, structured=None) -> m.AnswerRecord:
    return m.AnswerRecord(
        assessment_item_id=item.id,
        response_type=item.response_type,
        text_response=text,
        structured_response=structured or {},
    )


def test_multiple_choice_correct_and_wrong():
    item = _item("multiple_choice", {"correct_index": 2, "options": ["a", "b", "c"]})
    assert validators.validate_multiple_choice(item, _answer(item, structured={"choice_index": 2}))["passed"] is True
    assert validators.validate_multiple_choice(item, _answer(item, structured={"choice_index": 0}))["passed"] is False
    # Answer given as option text
    assert validators.validate_multiple_choice(item, _answer(item, text="c"))["passed"] is True


def test_numeric_with_tolerance():
    item = _item("numeric", {"expected": 5.0, "tolerance": 0.01})
    assert validators.validate_numeric_answer(item, _answer(item, text="5"))["passed"] is True
    assert validators.validate_numeric_answer(item, _answer(item, text="5.005"))["passed"] is True
    assert validators.validate_numeric_answer(item, _answer(item, text="5.1"))["passed"] is False
    assert validators.validate_numeric_answer(item, _answer(item, text="abc"))["passed"] is False


def test_math_expression_safe_eval():
    item = _item("structured", {"expected_value": 5.0})
    assert validators.validate_math_expression_or_steps(item, _answer(item, text="2+3"))["passed"] is True
    assert validators.validate_math_expression_or_steps(item, _answer(item, text="2*3"))["passed"] is False
    # Unsafe expression is rejected (no code execution)
    res = validators.validate_math_expression_or_steps(item, _answer(item, text="__import__('os').system('echo hi')"))
    assert res["passed"] is False


def test_math_steps():
    item = _item("structured", {"expected_steps": ["add", "divide"]})
    ans = _answer(item, structured={"steps": ["Add", "Divide"]})
    assert validators.validate_math_expression_or_steps(item, ans)["passed"] is True


def test_coding_static_check_not_executed():
    item = _item("code", {"required_tokens": ["def", "return"]})
    res = validators.run_coding_tests_in_sandbox(item, _answer(item, text="def f():\n    return 1"))
    assert res["executed"] is False
    assert res["passed"] is True
    assert "NOT executed" in res["note"]


def test_speech_transcript():
    ans = m.AnswerRecord(
        assessment_item_id="i1", response_type="speech", text_response="hello there", artifact_ref="audio/1.wav"
    )
    res = validators.get_speech_transcript(ans)
    assert res["has_transcript"] is True
    assert res["artifact_ref"] == "audio/1.wav"


# ---------------------------------------------------------------------------
# Evaluator agent tests
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture
async def session():
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as s:
        yield s
    await engine.dispose()


def _assessment() -> m.Assessment:
    return m.Assessment(
        title="Academy test",
        stage="academy",
        pass_score=0.6,
        items=[
            m.AssessmentItem(
                prompt="2+3?",
                response_type="numeric",
                evaluation_config={"expected": 5},
                max_score=2.0,
            ),
            m.AssessmentItem(
                prompt="Explain why.",
                response_type="text",
                max_score=2.0,
            ),
        ],
        rubric=[
            m.RubricCriterion(name="Correctness", description="d", weight=1, max_score=2),
            m.RubricCriterion(name="Reasoning", description="d", weight=1, max_score=2),
        ],
        learning_objective_ids=["obj1"],
    )


async def _seed(session: AsyncSession, assessment: m.Assessment, status: str = "submitted"):
    await repo.save_definition(session, "u1", "assessment", assessment)
    attempt = m.AssessmentAttempt(
        user_id="u1",
        assessment_id=assessment.id,
        stage="academy",
        status=status,
        answers=[
            m.AnswerRecord(
                assessment_item_id=assessment.items[0].id,
                response_type="numeric",
                text_response="5",
            ),
            m.AnswerRecord(
                assessment_item_id=assessment.items[1].id,
                response_type="text",
                text_response="Because 2 and 3 make 5.",
            ),
        ],
    )
    await repo.save_attempt(session, attempt)
    await session.commit()
    return attempt


def test_build_scorecard_recomputes_verdict_and_bounds():
    ev = Evaluator()
    assessment = _assessment()
    attempt = m.AssessmentAttempt(user_id="u1", assessment_id=assessment.id, stage="academy")
    draft = EvaluatorDraft(
        total_score=3.0, max_score=4.0, percentage=75, verdict="fail",
        dimension_scores={"correctness": 2, "reasoning": 1},
        evidence=[
            {
                "criterion_id": assessment.rubric[0].id,
                "assessment_item_id": assessment.items[0].id,
                "description": "numeric",
                "actual_evidence": "5",
                "expected_evidence": "5",
                "score": 2,
                "max_score": 2,
                "passed": True,
            }
        ],
    )
    sc = ev.build_scorecard(assessment, attempt, draft)
    assert sc.percentage == 75.0
    assert sc.verdict == "pass"  # recomputed from pass_score 0.6


def test_build_scorecard_rejects_out_of_bounds():
    ev = Evaluator()
    assessment = _assessment()
    attempt = m.AssessmentAttempt(user_id="u1", assessment_id=assessment.id, stage="academy")
    draft = EvaluatorDraft(total_score=99, max_score=4, percentage=100, verdict="pass")
    with pytest.raises(EvaluatorError):
        ev.build_scorecard(assessment, attempt, draft)


def test_build_scorecard_rejects_unknown_criterion():
    ev = Evaluator()
    assessment = _assessment()
    attempt = m.AssessmentAttempt(user_id="u1", assessment_id=assessment.id, stage="academy")
    draft = EvaluatorDraft(
        total_score=2, max_score=4, percentage=50, verdict="partial",
        evidence=[
            {
                "criterion_id": "does-not-exist",
                "description": "x",
                "actual_evidence": "a",
                "expected_evidence": "b",
                "score": 1,
                "max_score": 1,
                "passed": True,
            }
        ],
    )
    with pytest.raises(EvaluatorError):
        ev.build_scorecard(assessment, attempt, draft)


@pytest.mark.asyncio
async def test_deterministic_evidence_runs(session: AsyncSession):
    assessment = _assessment()
    attempt = await _seed(session, assessment)
    ev = Evaluator()
    evidence = ev.run_deterministic(assessment, attempt)
    assert len(evidence) == 2
    numeric = next(e for e in evidence if e["validator"] == "numeric")
    assert numeric["passed"] is True


@pytest.mark.asyncio
async def test_double_submit_blocked(session: AsyncSession):
    assessment = _assessment()
    attempt = await _seed(session, assessment, status="evaluated")
    ev = Evaluator()
    with pytest.raises(EvaluatorError):
        await ev.evaluate(
            session,
            EvaluatorInput(
                user_id="u1",
                attempt_id=attempt.id,
                assessment_id=assessment.id,
                stage="academy",
            ),
        )


@pytest.mark.asyncio
async def test_wrong_user_blocked(session: AsyncSession):
    assessment = _assessment()
    attempt = await _seed(session, assessment)
    ev = Evaluator()
    with pytest.raises(EvaluatorError):
        await ev.evaluate(
            session,
            EvaluatorInput(
                user_id="intruder",
                attempt_id=attempt.id,
                assessment_id=assessment.id,
                stage="academy",
            ),
        )


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_evaluate_persists_scorecard_and_mastery(session: AsyncSession):
    assessment = _assessment()
    attempt = await _seed(session, assessment)
    ev = Evaluator()
    out = await ev.evaluate(
        session,
        EvaluatorInput(
            user_id="u1",
            attempt_id=attempt.id,
            assessment_id=assessment.id,
            stage="academy",
        ),
    )
    await session.commit()

    sc = out.scorecard
    assert sc.attempt_id == attempt.id
    assert sc.assessment_id == assessment.id
    assert 0 <= sc.total_score <= sc.max_score
    assert sc.verdict in ("pass", "fail", "partial")

    # Attempt linked + evaluated
    loaded = await repo.get_attempt(session, attempt.id)
    assert loaded.status == "evaluated"
    assert loaded.scorecard_id == sc.id
    assert loaded.passed == (sc.verdict == "pass")

    # Mastery updated for the objective
    mastery = await repo.list_mastery(session, "u1")
    assert any(mp.learning_objective_id == "obj1" for mp in mastery)

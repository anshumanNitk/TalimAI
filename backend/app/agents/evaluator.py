"""Evaluator agent.

Invoked only when a learner submits an assessment attempt. It:
1. loads the assessment and attempt;
2. checks the attempt is in a submitted/evaluable state;
3. runs deterministic validators first where possible;
4. asks Sarvam for a structured scorecard using the rubric + evidence;
5. validates score bounds, criterion IDs, evidence references and verdict;
6. saves the ScoreCard and links it to the attempt;
7. updates objective mastery and records evidence-backed misconceptions.

It never awards badges or unlocks Gyms — that is the deterministic progression
service (Step 10).
"""

from __future__ import annotations

import json
import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.agent_io import EvaluatorDraft, EvaluatorInput, EvaluatorOutput
from app.services import validators
from app.services.sarvam_service import SarvamService

logger = logging.getLogger(__name__)


class EvaluatorError(ValueError):
    """Raised when an attempt cannot be evaluated or the scorecard is invalid."""


# Phrases that indicate the model leaked its own prompt/debug reasoning into the
# learner-facing remarks. Such remarks are replaced with a clean summary.
_DEBUG_MARKERS = (
    "the rubric",
    "deterministic evidence",
    "provided prompt",
    "no scoring criteria",
    "fields are empty",
    "in the prompt",
    "as an ai",
    "i cannot",
    "json",
)


def _clean_remarks(remarks: str | None, fallback: str) -> str:
    """Return learner-safe remarks, replacing leaked prompt/debug text."""
    text = (remarks or "").strip()
    if not text:
        return fallback
    lowered = text.lower()
    if any(marker in lowered for marker in _DEBUG_MARKERS):
        return fallback
    return text


def _system_prompt(
    assessment: m.Assessment,
    attempt: m.AssessmentAttempt,
    deterministic: list[dict[str, Any]],
) -> str:
    rubric = [
        {
            "id": r.id,
            "name": r.name,
            "description": r.description,
            "weight": r.weight,
            "max_score": r.max_score,
        }
        for r in assessment.rubric
    ]
    items = [
        {
            "id": it.id,
            "prompt": it.prompt,
            "response_type": it.response_type,
            "max_score": it.max_score,
            "learning_objective_ids": it.learning_objective_ids,
        }
        for it in assessment.items
    ]
    answers = [
        {
            "assessment_item_id": a.assessment_item_id,
            "response_type": a.response_type,
            "text_response": a.text_response,
            "structured_response": a.structured_response,
            "hints_used": a.hints_used,
            "time_taken_seconds": a.time_taken_seconds,
        }
        for a in attempt.answers
    ]
    return (
        "You are the Evaluator for Talim. Grade the learner's submitted attempt "
        "against the rubric and produce a structured scorecard.\n"
        "Rules:\n"
        "- Use the deterministic evidence where provided; do not contradict it.\n"
        "- Every score must be supported by evidence. Do not invent evidence.\n"
        "- total_score must be within [0, max_score]; percentage = 100*total/max.\n"
        "- verdict is 'pass' if percentage >= pass_score*100, 'fail' if clearly below, "
        "otherwise 'partial'.\n"
        "- Distinguish independent performance from assisted performance using hints_used.\n"
        "- For coding, do NOT claim code executed unless deterministic evidence says executed=true.\n"
        "- For spoken language, do not treat accent or dialect as a correctness failure.\n"
        f"- Assessment: {assessment.title} (stage={assessment.stage}); "
        f"pass_score={assessment.pass_score}; max_hints={assessment.max_hints}.\n"
        f"- Rubric: {json.dumps(rubric)}\n"
        f"- Items: {json.dumps(items)}\n"
        f"- Learner answers: {json.dumps(answers)}\n"
        f"- Deterministic evidence: {json.dumps(deterministic)}\n"
        f"- Attempt hints_used={attempt.hints_used}, retries={attempt.retries}."
    )


class Evaluator:
    def __init__(self, sarvam: SarvamService | None = None) -> None:
        self._sarvam = sarvam or SarvamService()

    # -- deterministic pass ----------------------------------------------

    def run_deterministic(
        self, assessment: m.Assessment, attempt: m.AssessmentAttempt
    ) -> list[dict[str, Any]]:
        by_item = {a.assessment_item_id: a for a in attempt.answers}
        evidence: list[dict[str, Any]] = []
        for item in assessment.items:
            answer = by_item.get(item.id)
            if answer is None:
                evidence.append(
                    {
                        "item_id": item.id,
                        "validator": "missing",
                        "passed": False,
                        "score": 0.0,
                        "max_score": item.max_score,
                        "errors": ["no answer submitted"],
                    }
                )
                continue
            evidence.append(validators.validate_item(item, answer))
        return evidence

    # -- model pass -------------------------------------------------------

    def generate_draft(
        self,
        assessment: m.Assessment,
        attempt: m.AssessmentAttempt,
        deterministic: list[dict[str, Any]],
    ) -> EvaluatorDraft:
        return self._sarvam.invoke_structured(
            [
                ("system", _system_prompt(assessment, attempt, deterministic)),
                ("human", "Evaluate this attempt and return the scorecard."),
            ],
            EvaluatorDraft,
            max_tokens=4096,
        )

    # -- validation -------------------------------------------------------

    def build_scorecard(
        self,
        assessment: m.Assessment,
        attempt: m.AssessmentAttempt,
        draft: EvaluatorDraft,
    ) -> m.ScoreCard:
        """Validate the draft and build a canonical ScoreCard."""
        max_score = draft.max_score if draft.max_score > 0 else sum(
            it.max_score for it in assessment.items
        )
        if max_score <= 0:
            max_score = 1.0

        if draft.total_score < 0 or draft.total_score > max_score + 1e-6:
            raise EvaluatorError(
                f"total_score {draft.total_score} out of bounds [0, {max_score}]."
            )

        percentage = round(100.0 * draft.total_score / max_score, 2)
        # Recompute verdict from pass_score to keep it consistent.
        pass_pct = assessment.pass_score * 100.0
        if percentage >= pass_pct:
            verdict = "pass"
        elif percentage >= pass_pct * 0.5:
            verdict = "partial"
        else:
            verdict = "fail"

        criterion_ids = {r.id for r in assessment.rubric}
        item_ids = {it.id for it in assessment.items}

        mistakes: list[m.Mistake] = []
        for raw in draft.mistakes:
            if isinstance(raw, str):
                # Coerce a plain-string mistake into a minimal valid Mistake.
                mistakes.append(
                    m.Mistake(
                        concept=raw[:200],
                        expected="",
                        actual="",
                        explanation=raw,
                        error_type="other",
                    )
                )
                continue
            try:
                mistakes.append(m.Mistake.model_validate(raw))
            except Exception as exc:
                logger.warning("evaluator_skipped_invalid_mistake error=%s", exc)

        evidence: list[m.EvidenceItem] = []
        for raw in draft.evidence:
            if isinstance(raw, str):
                # Coerce a plain-string evidence note into a minimal EvidenceItem.
                evidence.append(
                    m.EvidenceItem(
                        description=raw[:200],
                        actual_evidence=raw,
                        expected_evidence="",
                        score=0.0,
                        max_score=0.0,
                        passed=False,
                    )
                )
                continue
            try:
                ev = m.EvidenceItem.model_validate(raw)
            except Exception as exc:
                logger.warning("evaluator_skipped_invalid_evidence error=%s", exc)
                continue
            if ev.criterion_id is not None and ev.criterion_id not in criterion_ids:
                raise EvaluatorError(
                    f"Evidence references unknown criterion '{ev.criterion_id}'."
                )
            if ev.assessment_item_id is not None and ev.assessment_item_id not in item_ids:
                raise EvaluatorError(
                    f"Evidence references unknown item '{ev.assessment_item_id}'."
                )
            if ev.score < 0 or ev.score > ev.max_score + 1e-6:
                raise EvaluatorError(
                    f"Evidence score {ev.score} out of bounds [0, {ev.max_score}]."
                )
            evidence.append(ev)

        fallback_remarks = (
            f"Scored {percentage:.0f}% ({verdict}). "
            + (
                "You met the pass mark — well done."
                if verdict == "pass"
                else "Review the feedback and try again."
            )
        )
        return m.ScoreCard(
            assessment_id=assessment.id,
            attempt_id=attempt.id,
            total_score=draft.total_score,
            max_score=max_score,
            percentage=percentage,
            verdict=verdict,
            dimension_scores=draft.dimension_scores,
            strengths=draft.strengths,
            weaknesses=draft.weaknesses,
            mistakes=mistakes,
            evidence=evidence,
            remarks=_clean_remarks(draft.remarks, fallback_remarks),
            improvement_suggestions=draft.improvement_suggestions,
            hints_used=attempt.hints_used,
        )

    # -- deterministic fallback ------------------------------------------

    def build_deterministic_scorecard(
        self,
        assessment: m.Assessment,
        attempt: m.AssessmentAttempt,
        deterministic: list[dict[str, Any]],
    ) -> m.ScoreCard:
        """Build a scorecard from deterministic evidence alone (no LLM).

        Used when the model cannot grade (e.g. an empty rubric/items prompt) so
        the learner still gets a real, evidence-backed score instead of a 0%
        fail with leaked debug text.
        """
        max_score = sum(it.max_score for it in assessment.items) or 1.0
        total = 0.0
        for ev in deterministic:
            score = ev.get("score")
            if isinstance(score, (int, float)):
                total += float(score)
            elif ev.get("passed") is True:
                total += float(ev.get("max_score", 1.0))
        total = max(0.0, min(total, max_score))
        percentage = round(100.0 * total / max_score, 2)
        pass_pct = assessment.pass_score * 100.0
        if percentage >= pass_pct:
            verdict = "pass"
        elif percentage >= pass_pct * 0.5:
            verdict = "partial"
        else:
            verdict = "fail"
        return m.ScoreCard(
            assessment_id=assessment.id,
            attempt_id=attempt.id,
            total_score=total,
            max_score=max_score,
            percentage=percentage,
            verdict=verdict,
            remarks=(
                f"Scored {percentage:.0f}% ({verdict}) from your submitted answers."
            ),
            hints_used=attempt.hints_used,
        )

    # -- mastery + misconceptions ----------------------------------------

    async def _update_mastery(
        self,
        session: AsyncSession,
        assessment: m.Assessment,
        attempt: m.AssessmentAttempt,
        scorecard: m.ScoreCard,
    ) -> None:
        """Update MasteryProgress for each objective in the assessment."""
        existing = {
            mp.learning_objective_id: mp
            for mp in await repo.list_mastery(session, attempt.user_id)
        }
        independent = attempt.hints_used == 0
        for obj_id in assessment.learning_objective_ids:
            mp = existing.get(obj_id)
            if mp is None:
                mp = m.MasteryProgress(
                    user_id=attempt.user_id,
                    learning_objective_id=obj_id,
                    subtopic_id="",
                )
            mp.attempt_count += 1
            if scorecard.verdict == "pass" and independent:
                mp.independent_passes += 1
            # Simple running mastery score (0..1) from percentage.
            new_score = scorecard.percentage / 100.0
            mp.mastery_score = round(
                (mp.mastery_score * (mp.attempt_count - 1) + new_score)
                / mp.attempt_count,
                4,
            )
            if mp.mastery_score >= 0.8 and mp.independent_passes >= 1:
                mp.status = "mastered"
            elif mp.mastery_score >= 0.5:
                mp.status = "developing"
            else:
                mp.status = "learning"
            mp.last_attempt_id = attempt.id
            mp.last_assessed_at = scorecard.evaluated_at
            await repo.upsert_mastery(session, mp)

    async def _record_misconceptions(
        self,
        session: AsyncSession,
        attempt: m.AssessmentAttempt,
        scorecard: m.ScoreCard,
    ) -> list[str]:
        """Record recurring misconceptions from evidence-backed mistakes."""
        existing = await repo.list_misconceptions(session, attempt.user_id)
        by_key = {(mc.learning_objective_id, mc.description): mc for mc in existing}
        ids: list[str] = []
        for mistake in scorecard.mistakes:
            key = (mistake.learning_objective_id, mistake.concept)
            mc = by_key.get(key)
            if mc is None:
                mc = m.Misconception(
                    user_id=attempt.user_id,
                    learning_objective_id=mistake.learning_objective_id,
                    description=mistake.concept,
                    misconception_type=mistake.error_type,
                    occurrence_count=1,
                    evidence_attempt_ids=[attempt.id],
                )
                by_key[key] = mc
            else:
                mc.occurrence_count += 1
                if attempt.id not in mc.evidence_attempt_ids:
                    mc.evidence_attempt_ids.append(attempt.id)
                mc.last_seen_at = scorecard.evaluated_at
            await repo.save_misconception(session, mc)
            ids.append(mc.id)
        return ids

    # -- full flow --------------------------------------------------------

    async def evaluate(
        self, session: AsyncSession, inp: EvaluatorInput
    ) -> EvaluatorOutput:
        """Evaluate a submitted attempt and persist the scorecard."""
        attempt = await repo.get_attempt(session, inp.attempt_id)
        if attempt is None:
            raise EvaluatorError(f"Attempt '{inp.attempt_id}' not found.")
        if attempt.user_id != inp.user_id:
            raise EvaluatorError("Attempt does not belong to this learner.")
        if attempt.status == "evaluated":
            raise EvaluatorError("Attempt has already been evaluated.")
        if attempt.status not in ("submitted", "in_progress"):
            raise EvaluatorError(
                f"Attempt status '{attempt.status}' is not evaluable."
            )

        definition = await repo.get_definition(session, attempt.assessment_id)
        if definition is None or definition[0] != "assessment":
            raise EvaluatorError(
                f"Assessment '{attempt.assessment_id}' not found."
            )
        assessment = m.Assessment.model_validate(definition[1])

        deterministic = self.run_deterministic(assessment, attempt)
        # If the assessment has no rubric or items, the model has nothing to grade
        # against and tends to leak its prompt. Grade deterministically instead.
        if not assessment.rubric or not assessment.items:
            scorecard = self.build_deterministic_scorecard(
                assessment, attempt, deterministic
            )
        else:
            try:
                draft = self.generate_draft(assessment, attempt, deterministic)
                scorecard = self.build_scorecard(assessment, attempt, draft)
            except Exception as exc:  # noqa: BLE001 - never fail the learner on a model error
                logger.warning("evaluator_model_failed error=%s", exc)
                scorecard = self.build_deterministic_scorecard(
                    assessment, attempt, deterministic
                )

        # Persist scorecard and link to attempt.
        await repo.save_scorecard(session, attempt.user_id, scorecard)
        attempt.scorecard_id = scorecard.id
        attempt.status = "evaluated"
        attempt.passed = scorecard.verdict == "pass"
        attempt.correct_count = sum(
            1 for e in deterministic if e.get("passed") is True
        )
        attempt.wrong_count = sum(
            1 for e in deterministic if e.get("passed") is False
        )
        await repo.save_attempt(session, attempt)

        # Mastery + misconceptions.
        await self._update_mastery(session, assessment, attempt, scorecard)
        misconception_ids = await self._record_misconceptions(
            session, attempt, scorecard
        )
        if misconception_ids:
            scorecard.misconception_ids = misconception_ids
            await repo.save_scorecard(session, attempt.user_id, scorecard)

        return EvaluatorOutput(scorecard=scorecard, notes="")

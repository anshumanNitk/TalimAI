"""Deterministic progression and badge services.

Plain backend logic — never an LLM decision. The Evaluator produces a
scorecard; this service applies the stored criteria to update Gym progress,
award badges exactly once, unlock the next Gym and gate the Championship.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import memory_repo as repo
from app.schemas import memory as m

logger = logging.getLogger(__name__)


class ProgressionError(ValueError):
    """Raised when progression cannot be applied."""


class ProgressionService:
    # -- helpers ----------------------------------------------------------

    async def _load_gym(self, session: AsyncSession, gym_id: str) -> m.GymDefinition | None:
        definition = await repo.get_definition(session, gym_id)
        if definition is None or definition[0] != "gym":
            return None
        return m.GymDefinition.model_validate(definition[1])

    async def _load_assessment(
        self, session: AsyncSession, assessment_id: str
    ) -> m.Assessment | None:
        definition = await repo.get_definition(session, assessment_id)
        if definition is None or definition[0] != "assessment":
            return None
        return m.Assessment.model_validate(definition[1])

    async def _cleared_gym_ids(self, session: AsyncSession, user_id: str) -> set[str]:
        progress = await repo.list_gym_progress(session, user_id)
        return {p.gym_id for p in progress if p.status == "cleared"}

    async def _event(
        self,
        session: AsyncSession,
        user_id: str,
        event_type: str,
        *,
        gym_id: str | None = None,
        attempt_id: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        await repo.save_learning_event(
            session,
            m.LearningEvent(
                user_id=user_id,
                event_type=event_type,  # type: ignore[arg-type]
                gym_id=gym_id,
                attempt_id=attempt_id,
                details=details or {},
            ),
        )

    # -- gym prerequisites -------------------------------------------------

    async def check_gym_prerequisites(
        self, session: AsyncSession, user_id: str, gym: m.GymDefinition
    ) -> bool:
        """True when every prerequisite Gym has been cleared."""
        if not gym.prerequisite_gym_ids:
            return True
        cleared = await self._cleared_gym_ids(session, user_id)
        return all(pid in cleared for pid in gym.prerequisite_gym_ids)

    async def unlock_gym(
        self, session: AsyncSession, user_id: str, gym: m.GymDefinition
    ) -> m.GymProgress:
        """Unlock a Gym if its prerequisites are met (idempotent)."""
        progress = await repo.get_gym_progress(session, user_id, gym.id)
        if progress is None:
            progress = m.GymProgress(user_id=user_id, gym_id=gym.id, status="locked")
        if progress.status == "locked" and await self.check_gym_prerequisites(
            session, user_id, gym
        ):
            progress.status = "unlocked"
            await repo.upsert_gym_progress(session, progress)
            await self._event(session, user_id, "gym_unlocked", gym_id=gym.id)
        return progress

    # -- badge award (exactly once) ---------------------------------------

    async def award_badge_once(
        self,
        session: AsyncSession,
        user_id: str,
        gym: m.GymDefinition,
        scorecard_id: str,
    ) -> m.BadgeAward | None:
        """Award the Gym's badge at most once. Returns the award or None if already held."""
        existing = await repo.list_badges(session, user_id)
        if any(b.gym_id == gym.id for b in existing):
            return None
        award = m.BadgeAward(
            user_id=user_id,
            badge_id=gym.badge_id,
            gym_id=gym.id,
            scorecard_id=scorecard_id,
        )
        try:
            async with session.begin_nested():
                await repo.award_badge(session, award)
        except IntegrityError:
            # Unique constraint (user_id, gym_id) — already awarded.
            logger.info("badge_already_awarded user=%s gym=%s", user_id, gym.id)
            return None
        await self._event(
            session,
            user_id,
            "badge_earned",
            gym_id=gym.id,
            details={"badge_id": gym.badge_id, "scorecard_id": scorecard_id},
        )
        return award

    # -- gym clearing ------------------------------------------------------

    async def _clear_gym(
        self,
        session: AsyncSession,
        user_id: str,
        gym: m.GymDefinition,
        attempt: m.AssessmentAttempt,
        scorecard: m.ScoreCard,
    ) -> m.GymProgress:
        progress = await repo.get_gym_progress(session, user_id, gym.id)
        if progress is None:
            progress = m.GymProgress(user_id=user_id, gym_id=gym.id, status="in_progress")
        progress.attempt_count += 1
        progress.latest_attempt_id = attempt.id
        progress.best_scorecard_id = scorecard.id
        progress.status = "cleared"
        progress.cleared_at = scorecard.evaluated_at
        await repo.upsert_gym_progress(session, progress)

        award = await self.award_badge_once(session, user_id, gym, scorecard.id)
        if award is not None:
            progress.badge_awarded = True
            await repo.upsert_gym_progress(session, progress)

        await self._event(
            session,
            user_id,
            "gym_cleared",
            gym_id=gym.id,
            attempt_id=attempt.id,
            details={"scorecard_id": scorecard.id},
        )
        return progress

    async def _record_gym_attempt(
        self,
        session: AsyncSession,
        user_id: str,
        gym: m.GymDefinition,
        attempt: m.AssessmentAttempt,
        scorecard: m.ScoreCard,
    ) -> m.GymProgress:
        progress = await repo.get_gym_progress(session, user_id, gym.id)
        if progress is None:
            progress = m.GymProgress(user_id=user_id, gym_id=gym.id, status="in_progress")
        progress.attempt_count += 1
        progress.latest_attempt_id = attempt.id
        if progress.status == "locked":
            progress.status = "in_progress"
        await repo.upsert_gym_progress(session, progress)
        return progress

    # -- championship ------------------------------------------------------

    async def unlock_championship_if_ready(
        self, session: AsyncSession, user_id: str
    ) -> m.ChampionshipMemory | None:
        """Unlock the Championship when all curriculum Gyms are cleared."""
        championship = await repo.get_championship(session, user_id)
        if championship is None or championship.unlocked:
            return championship
        curriculum = await repo.get_latest_curriculum_for_user(session, user_id)
        if curriculum is None or not curriculum.gym_ids:
            return championship
        cleared = await self._cleared_gym_ids(session, user_id)
        if all(gid in cleared for gid in curriculum.gym_ids):
            championship.unlocked = True
            await repo.save_championship(session, championship)
            await self._event(session, user_id, "championship_unlocked")
        return championship

    async def compare_baseline_and_championship(
        self, session: AsyncSession, user_id: str
    ) -> dict[str, Any]:
        """Build the baseline-vs-championship comparison for the final report."""
        championship = await repo.get_championship(session, user_id)
        if championship is None:
            return {}
        baseline_sc = None
        final_sc = None
        if championship.baseline_attempt_id:
            baseline_attempt = await repo.get_attempt(
                session, championship.baseline_attempt_id
            )
            if baseline_attempt and baseline_attempt.scorecard_id:
                baseline_sc = await repo.get_scorecard(
                    session, baseline_attempt.scorecard_id
                )
        if championship.final_scorecard_id:
            final_sc = await repo.get_scorecard(session, championship.final_scorecard_id)

        summary: dict[str, Any] = {}
        if baseline_sc is not None:
            summary["baseline_percentage"] = baseline_sc.percentage
            summary["baseline_verdict"] = baseline_sc.verdict
            summary["baseline_hints_used"] = baseline_sc.hints_used
        if final_sc is not None:
            summary["final_percentage"] = final_sc.percentage
            summary["final_verdict"] = final_sc.verdict
            summary["final_hints_used"] = final_sc.hints_used
        if baseline_sc is not None and final_sc is not None:
            summary["percentage_gain"] = round(
                final_sc.percentage - baseline_sc.percentage, 2
            )
            summary["hints_reduced"] = final_sc.hints_used < baseline_sc.hints_used
            # Per-dimension improvement
            dims: dict[str, float] = {}
            for key, final_val in final_sc.dimension_scores.items():
                base_val = baseline_sc.dimension_scores.get(key)
                if base_val is not None:
                    dims[key] = round(final_val - base_val, 2)
            summary["dimension_gains"] = dims
        return summary

    # -- main entry point --------------------------------------------------

    async def on_attempt_evaluated(
        self, session: AsyncSession, attempt_id: str
    ) -> dict[str, Any]:
        """Apply stage-specific progression after an attempt is evaluated.

        Returns a compact result describing what changed.
        """
        attempt = await repo.get_attempt(session, attempt_id)
        if attempt is None:
            raise ProgressionError(f"Attempt '{attempt_id}' not found.")
        if attempt.status != "evaluated" or not attempt.scorecard_id:
            raise ProgressionError("Attempt is not evaluated yet.")
        scorecard = await repo.get_scorecard(session, attempt.scorecard_id)
        if scorecard is None:
            raise ProgressionError("Scorecard not found for attempt.")

        result: dict[str, Any] = {
            "stage": attempt.stage,
            "passed": scorecard.verdict == "pass",
            "badge_awarded": False,
            "gym_cleared": False,
            "unlocked_gyms": [],
            "championship_unlocked": False,
        }

        if attempt.stage == "baseline":
            # Record baseline on the original problem / championship; no badge.
            championship = await repo.get_championship(session, attempt.user_id)
            if championship is not None:
                championship.baseline_attempt_id = attempt.id
                await repo.save_championship(session, championship)
            await self._event(
                session,
                attempt.user_id,
                "baseline_completed",
                attempt_id=attempt.id,
                details={"scorecard_id": scorecard.id},
            )
            return result

        if attempt.stage == "academy":
            # Academy completion updates progress but never awards a Gym badge.
            await self._event(
                session,
                attempt.user_id,
                "assessment_passed" if scorecard.verdict == "pass" else "assessment_failed",
                attempt_id=attempt.id,
                details={"scorecard_id": scorecard.id, "stage": "academy"},
            )
            if scorecard.verdict == "pass":
                await self._event(
                    session,
                    attempt.user_id,
                    "module_completed",
                    attempt_id=attempt.id,
                    details={"assessment_id": attempt.assessment_id},
                )
            return result

        if attempt.stage == "gym":
            if not attempt.gym_id:
                raise ProgressionError("Gym attempt has no gym_id.")
            gym = await self._load_gym(session, attempt.gym_id)
            if gym is None:
                raise ProgressionError(f"Gym '{attempt.gym_id}' not found.")

            if scorecard.verdict == "pass":
                await self._clear_gym(
                    session, attempt.user_id, gym, attempt, scorecard
                )
                result["gym_cleared"] = True
                result["badge_awarded"] = True

                # Unlock any gyms whose prerequisites are now satisfied.
                curriculum = await repo.get_latest_curriculum_for_user(
                    session, attempt.user_id
                )
                if curriculum is not None:
                    for gid in curriculum.gym_ids:
                        other = await self._load_gym(session, gid)
                        if other is None or other.id == gym.id:
                            continue
                        before = await repo.get_gym_progress(
                            session, attempt.user_id, other.id
                        )
                        was_locked = before is None or before.status == "locked"
                        after = await self.unlock_gym(session, attempt.user_id, other)
                        if was_locked and after.status == "unlocked":
                            result["unlocked_gyms"].append(other.id)

                champ = await self.unlock_championship_if_ready(session, attempt.user_id)
                result["championship_unlocked"] = bool(champ and champ.unlocked)
            else:
                await self._record_gym_attempt(
                    session, attempt.user_id, gym, attempt, scorecard
                )
                await self._event(
                    session,
                    attempt.user_id,
                    "assessment_failed",
                    gym_id=gym.id,
                    attempt_id=attempt.id,
                    details={"scorecard_id": scorecard.id, "stage": "gym"},
                )
            return result

        if attempt.stage == "championship":
            championship = await repo.get_championship(session, attempt.user_id)
            if championship is None:
                raise ProgressionError("Championship record not found.")
            championship.final_attempt_id = attempt.id
            championship.final_scorecard_id = scorecard.id
            championship.completed = True
            championship.completed_at = scorecard.evaluated_at
            # Save first so the comparison can read the final scorecard id.
            await repo.save_championship(session, championship)
            championship.comparison_summary = await self.compare_baseline_and_championship(
                session, attempt.user_id
            )
            championship.improvement_areas = list(scorecard.weaknesses)
            await repo.save_championship(session, championship)
            await self._event(
                session,
                attempt.user_id,
                "championship_completed",
                attempt_id=attempt.id,
                details={"scorecard_id": scorecard.id},
            )
            result["championship_completed"] = True
            return result

        return result

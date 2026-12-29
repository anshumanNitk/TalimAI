"""Graph nodes for the Talim orchestration workflow.

Each node is a small async function over ``GraphState``. Nodes open their own
DB session from a shared session factory and commit their own work. The
controller (not an LLM) decides which role runs for each product event.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.agents.evaluator import Evaluator, EvaluatorError
from app.agents.teacher import Teacher, TeacherError
from app.graph.state import MAX_TOOL_ITERATIONS, GraphState
from app.repositories import memory_repo as repo
from app.schemas.agent_io import (
    EvaluatorInput,
    LearningDesignerInput,
    TeacherTurnInput,
)
from app.services.curriculum_view import build_curriculum_view
from app.services.learning_designer import LearningDesigner, LearningDesignerError
from app.services.progression_service import ProgressionError, ProgressionService

logger = logging.getLogger(__name__)


class GraphNodes:
    """Binds the agents/services and a session factory to graph node functions."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        *,
        learning_designer: LearningDesigner | None = None,
        teacher: Teacher | None = None,
        evaluator: Evaluator | None = None,
        progression: ProgressionService | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._designer = learning_designer or LearningDesigner()
        self._teacher = teacher or Teacher()
        self._evaluator = evaluator or Evaluator()
        self._progression = progression or ProgressionService()

    # -- load trusted context --------------------------------------------

    async def load_context(self, state: GraphState) -> dict[str, Any]:
        """Load the learner's context from PostgreSQL (source of truth)."""
        user_id = state.get("user_id")
        if not user_id:
            return {"error": "missing trusted user_id"}

        async with self._session_factory() as session:
            persona = await repo.get_user_profile(session, user_id)
            teacher = await repo.get_teacher_config(session, user_id)
            original_problem = await repo.get_original_problem(session, user_id)
            curriculum = await repo.get_latest_curriculum_for_user(session, user_id)
            snapshot = None
            if state.get("session_id"):
                snapshot = await repo.get_state(session, state["session_id"])

        return {
            "trusted_user_id": user_id,
            "persona": persona.model_dump(mode="json") if persona else None,
            "teacher_config": teacher.model_dump(mode="json") if teacher else None,
            "original_problem": (
                original_problem.model_dump(mode="json") if original_problem else None
            ),
            "curriculum": curriculum.model_dump(mode="json") if curriculum else None,
            "state_snapshot": snapshot.model_dump(mode="json") if snapshot else None,
            "tool_iterations": state.get("tool_iterations", 0),
        }

    # -- deterministic routing -------------------------------------------

    def route_event(self, state: GraphState) -> str:
        """Deterministic route based on the product event."""
        if state.get("error"):
            return "finalize"
        event = state.get("event")
        if event == "plan":
            return "learning_designer"
        if event == "teacher_turn":
            return "teacher"
        if event == "assessment_submitted":
            return "evaluator"
        return "finalize"

    # -- Learning Designer ------------------------------------------------

    async def learning_designer(self, state: GraphState) -> dict[str, Any]:
        inp = LearningDesignerInput(
            user_id=state["trusted_user_id"],
            session_id=state.get("session_id"),
            domain=state["domain"],  # type: ignore[arg-type]
            topic=state["topic"],
            goal=state["goal"],
            original_problem_id=state.get("original_problem_id"),
            original_problem_description=state.get("original_problem_description"),
            preferred_language=state.get("preferred_language") or "English",
            experience_level=state.get("experience_level"),
            replace_existing=state.get("replace_existing", False),
        )
        try:
            async with self._session_factory() as session:
                plan = await self._designer.run(session, inp)
                await session.commit()
        except LearningDesignerError as exc:
            return {"error": str(exc)}
        except Exception as exc:  # noqa: BLE001 - never crash the request
            logger.exception("learning_designer_node_failed")
            return {"error": f"Learning Designer unavailable: {exc}"}
        return {
            "response": {
                "kind": "learning_plan",
                "curriculum_id": plan.curriculum.id,
                "modules": len(plan.curriculum.modules),
                "curriculum_view": build_curriculum_view(
                    plan.curriculum, [], {assessment.id: assessment for assessment in plan.assessments}
                ),
                "assessments": len(plan.assessments),
                "gyms": len(plan.gyms),
                "situations": len(plan.situations),
                "championship": plan.championship is not None,
            }
        }

    # -- Teacher ----------------------------------------------------------

    async def teacher(self, state: GraphState) -> dict[str, Any]:
        inp = TeacherTurnInput(
            user_id=state["trusted_user_id"],
            session_id=state.get("session_id", "default"),
            stage=state.get("stage", "academy"),  # type: ignore[arg-type]
            learner_message=state.get("learner_message", ""),
            language=state.get("language", "English"),
            module_id=state.get("module_id"),
            subtopic_id=state.get("subtopic_id"),
            learning_objective_id=state.get("learning_objective_id"),
            gym_id=state.get("gym_id"),
            situation_id=state.get("situation_id"),
            assessment_id=state.get("assessment_id"),
            assessment_active=state.get("assessment_active", False),
        )
        allowed = state.get("allowed_tool_ids")
        try:
            async with self._session_factory() as session:
                resp = await self._teacher.respond(
                    session,
                    inp,
                    allowed_tool_ids=set(allowed) if allowed is not None else None,
                )
                await session.commit()
        except TeacherError as exc:
            return {"error": str(exc)}
        except Exception as exc:  # noqa: BLE001 - never crash the request
            logger.exception("teacher_node_failed")
            return {"error": f"Teacher unavailable: {exc}"}

        return {
            "response": {
                "kind": "teacher_response",
                "text": resp.text,
                "display_text": resp.display_text,
                "board": [b.model_dump(mode="json") for b in resp.board],
                "ui_action": (
                    resp.ui_action.model_dump(mode="json") if resp.ui_action else None
                ),
                "question": resp.question,
                "metadata": resp.metadata,
            }
        }

    # -- bounded tool loop ------------------------------------------------

    async def execute_tool(self, state: GraphState) -> dict[str, Any]:
        """Record a validated UI tool action and advance the bounded loop."""
        iterations = state.get("tool_iterations", 0) + 1
        response = state.get("response") or {}
        ui_action = response.get("ui_action")
        return {
            "tool_iterations": iterations,
            "tool_result": {
                "tool_id": ui_action.get("tool_id") if ui_action else None,
                "action": ui_action.get("action") if ui_action else None,
                "iterations": iterations,
            },
        }

    def after_teacher(self, state: GraphState) -> str:
        """Continue the bounded tool loop only when a tool was requested."""
        response = state.get("response") or {}
        iterations = state.get("tool_iterations", 0)
        if response.get("ui_action") and iterations < MAX_TOOL_ITERATIONS:
            return "execute_tool"
        return "finalize"

    def after_tool(self, state: GraphState) -> str:
        """Loop back to the Teacher only if more iterations are allowed."""
        iterations = state.get("tool_iterations", 0)
        if iterations < MAX_TOOL_ITERATIONS and state.get("tool_result"):
            return "teacher"
        return "finalize"

    # -- Evaluator + progression -----------------------------------------

    async def evaluator(self, state: GraphState) -> dict[str, Any]:
        inp = EvaluatorInput(
            user_id=state["trusted_user_id"],
            attempt_id=state["attempt_id"],
            assessment_id=state.get("assessment_id", ""),
            stage=state.get("stage", "academy"),  # type: ignore[arg-type]
        )
        try:
            async with self._session_factory() as session:
                out = await self._evaluator.evaluate(session, inp)
                await session.commit()
        except EvaluatorError as exc:
            return {"error": str(exc)}
        except Exception as exc:  # noqa: BLE001 - never crash the request
            logger.exception("evaluator_node_failed")
            return {"error": f"Evaluator unavailable: {exc}"}

        return {
            "response": {
                "kind": "evaluation",
                "attempt_id": state["attempt_id"],
                "scorecard_id": out.scorecard.id,
                "verdict": out.scorecard.verdict,
                "percentage": out.scorecard.percentage,
            }
        }

    async def progression(self, state: GraphState) -> dict[str, Any]:
        """Apply deterministic progression after evaluation."""
        if state.get("error"):
            return {}
        try:
            async with self._session_factory() as session:
                result = await self._progression.on_attempt_evaluated(
                    session, state["attempt_id"]
                )
                await session.commit()
        except ProgressionError as exc:
            return {"error": str(exc)}
        except Exception as exc:  # noqa: BLE001 - never crash the request
            logger.exception("progression_node_failed")
            return {"error": f"Progression unavailable: {exc}"}

        response = dict(state.get("response") or {})
        response["progression"] = result
        return {"response": response}

    # -- finalize ---------------------------------------------------------

    async def finalize(self, state: GraphState) -> dict[str, Any]:
        """Return the structured response (or a safe error)."""
        if state.get("error"):
            return {"response": {"kind": "error", "error": state["error"]}}
        return {"response": state.get("response") or {"kind": "noop"}}

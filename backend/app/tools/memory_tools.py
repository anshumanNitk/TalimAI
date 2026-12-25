"""First backend memory tools.

Each tool is a typed async function bound to a *trusted* ``user_id`` (resolved
from session/auth context by the caller, never chosen by the LLM). Tools call
repository functions only — never raw SQL — and return compact dicts suitable
for the next model turn.

``build_langchain_tools`` wraps the same functions as LangChain tools for
Sarvam tool-calling, closing over the trusted user id and session.
"""

from __future__ import annotations

from typing import Any, Literal

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import memory_repo as repo
from app.schemas import memory as m


# ---------------------------------------------------------------------------
# Tool argument schemas (no user_id — it is always the trusted learner)
# ---------------------------------------------------------------------------


class _NoArgs(BaseModel):
    """No arguments."""


class GetCurriculumArgs(BaseModel):
    curriculum_id: str | None = Field(
        default=None, description="Curriculum id; omit to get the latest."
    )


class GetCurrentStateArgs(BaseModel):
    session_id: str = Field(description="Session id to load the snapshot for.")


class SaveUserProfileArgs(BaseModel):
    name: str
    age: int | None = None
    profession: str | None = None
    description: str = ""
    keywords: list[str] = Field(default_factory=list)
    avatar_id: str | None = None
    learning_domain: Literal["language", "public_speaking", "mathematics", "coding"]
    learning_topic: str
    goals: list[str] = Field(default_factory=list)
    motivation: str | None = None
    experience_level: str | None = None
    preferred_language: str = "English"
    learning_preferences: list[str] = Field(default_factory=list)


class SaveOriginalProblemArgs(BaseModel):
    raw_description: str
    domain: Literal["language", "public_speaking", "mathematics", "coding"]
    topic: str
    context: str | None = None
    desired_outcome: str
    constraints: list[str] = Field(default_factory=list)
    relevant_skills: list[str] = Field(default_factory=list)


class SaveCurriculumArgs(BaseModel):
    curriculum: m.Curriculum


class UpdateSessionStateArgs(BaseModel):
    session_id: str
    current_stage: m.LearningStage = "onboarding"
    curriculum_id: str | None = None
    current_module_id: str | None = None
    current_subtopic_id: str | None = None
    current_assessment_id: str | None = None
    current_assessment_item_id: str | None = None
    current_attempt_id: str | None = None
    current_gym_id: str | None = None
    current_situation_id: str | None = None
    current_question_hints_used: int = 0
    current_question_retries: int = 0


class SaveConversationMessageArgs(BaseModel):
    id: str | None = None
    session_id: str
    role: Literal["user", "teacher", "system"]
    content: str
    learning_stage: m.LearningStage
    module_id: str | None = None
    subtopic_id: str | None = None
    gym_id: str | None = None
    situation_id: str | None = None
    audio_ref: str | None = None


class MemoryTools:
    """Repository-backed memory tools scoped to one trusted learner."""

    def __init__(self, session: AsyncSession, user_id: str) -> None:
        self._session = session
        self._user_id = user_id

    # -- read tools -------------------------------------------------------

    async def get_user_profile(self) -> dict[str, Any]:
        """Return the learner's profile (persona), or a not-found marker."""
        persona = await repo.get_user_profile(self._session, self._user_id)
        if persona is None:
            return {"found": False}
        return {"found": True, "profile": persona.model_dump(mode="json")}

    async def get_original_problem(self) -> dict[str, Any]:
        """Return the learner's original problem from onboarding, if any."""
        problem = await repo.get_original_problem(self._session, self._user_id)
        if problem is None:
            return {"found": False}
        return {"found": True, "original_problem": problem.model_dump(mode="json")}

    async def get_curriculum(self, curriculum_id: str | None = None) -> dict[str, Any]:
        """Return a curriculum by id (must belong to this learner) or the latest."""
        if curriculum_id:
            curriculum = await repo.get_curriculum_for_user(
                self._session, self._user_id, curriculum_id
            )
        else:
            curriculum = await repo.get_latest_curriculum_for_user(
                self._session, self._user_id
            )
        if curriculum is None:
            return {"found": False}
        return {"found": True, "curriculum": curriculum.model_dump(mode="json")}

    async def get_current_state(self, session_id: str) -> dict[str, Any]:
        """Return the current session snapshot (StateMemory) for this learner."""
        state = await repo.get_state(self._session, session_id)
        if state is None or state.user_id != self._user_id:
            return {"found": False}
        return {"found": True, "state": state.model_dump(mode="json")}

    async def get_mastery_progress(self) -> dict[str, Any]:
        """Return the learner's mastery progress across learning objectives."""
        items = await repo.list_mastery(self._session, self._user_id)
        return {
            "found": bool(items),
            "mastery": [item.model_dump(mode="json") for item in items],
        }

    # -- write tools ------------------------------------------------------

    async def save_user_profile(self, profile: dict[str, Any]) -> dict[str, Any]:
        """Create or update the learner's profile. ``user_id`` is forced to the trusted id."""
        data = dict(profile)
        data["user_id"] = self._user_id
        persona = m.UserPersona.model_validate(data)
        await repo.save_user_profile(self._session, persona)
        return {"saved": True, "user_id": self._user_id}

    async def save_original_problem(self, problem: dict[str, Any]) -> dict[str, Any]:
        """Create or update the learner's original problem. ``user_id`` is forced."""
        data = dict(problem)
        data["user_id"] = self._user_id
        obj = m.OriginalProblem.model_validate(data)
        await repo.save_original_problem(self._session, obj)
        return {"saved": True, "id": obj.id}

    async def save_curriculum(self, curriculum: dict[str, Any]) -> dict[str, Any]:
        """Create or update a curriculum for this learner (idempotent by id)."""
        obj = m.Curriculum.model_validate(curriculum)
        await repo.save_curriculum(self._session, self._user_id, obj)
        return {"saved": True, "id": obj.id}

    async def update_session_state(self, state: dict[str, Any]) -> dict[str, Any]:
        """Create or update the current session snapshot. ``user_id`` is forced."""
        data = dict(state)
        data["user_id"] = self._user_id
        obj = m.StateMemory.model_validate(data)
        await repo.save_state(self._session, obj)
        return {"saved": True, "session_id": obj.session_id}

    async def save_conversation_message(
        self, message: dict[str, Any]
    ) -> dict[str, Any]:
        """Append a conversation message. Idempotent by message id."""
        data = dict(message)
        data["user_id"] = self._user_id
        obj = m.ConversationMessage.model_validate(data)
        existing = await repo.get_history_item(self._session, obj.id)
        if existing is not None:
            return {"saved": True, "id": obj.id, "duplicate": True}
        await repo.save_conversation_message(self._session, obj)
        return {"saved": True, "id": obj.id, "duplicate": False}


def build_langchain_tools(
    session: AsyncSession, user_id: str
) -> list[StructuredTool]:
    """Wrap the memory tools as LangChain tools bound to a trusted learner.

    The LLM never supplies ``user_id``; it is closed over here. Each tool has a
    typed ``args_schema`` so the model produces correct field names.
    """
    tools = MemoryTools(session, user_id)

    async def _get_user_profile() -> dict[str, Any]:
        return await tools.get_user_profile()

    async def _get_original_problem() -> dict[str, Any]:
        return await tools.get_original_problem()

    async def _get_curriculum(curriculum_id: str | None = None) -> dict[str, Any]:
        return await tools.get_curriculum(curriculum_id)

    async def _get_current_state(session_id: str) -> dict[str, Any]:
        return await tools.get_current_state(session_id)

    async def _get_mastery_progress() -> dict[str, Any]:
        return await tools.get_mastery_progress()

    async def _save_user_profile(**kwargs: Any) -> dict[str, Any]:
        return await tools.save_user_profile(kwargs)

    async def _save_original_problem(**kwargs: Any) -> dict[str, Any]:
        return await tools.save_original_problem(kwargs)

    async def _save_curriculum(curriculum: m.Curriculum) -> dict[str, Any]:
        return await tools.save_curriculum(curriculum.model_dump(mode="json"))

    async def _update_session_state(**kwargs: Any) -> dict[str, Any]:
        return await tools.update_session_state(kwargs)

    async def _save_conversation_message(**kwargs: Any) -> dict[str, Any]:
        return await tools.save_conversation_message(kwargs)

    return [
        StructuredTool.from_function(
            coroutine=_get_user_profile,
            name="get_user_profile",
            description="Get the learner's profile (name, domain, topic, goals, preferences).",
            args_schema=_NoArgs,
        ),
        StructuredTool.from_function(
            coroutine=_get_original_problem,
            name="get_original_problem",
            description="Get the learner's original real-world problem from onboarding.",
            args_schema=_NoArgs,
        ),
        StructuredTool.from_function(
            coroutine=_get_curriculum,
            name="get_curriculum",
            description="Get a curriculum by id, or the learner's latest curriculum.",
            args_schema=GetCurriculumArgs,
        ),
        StructuredTool.from_function(
            coroutine=_get_current_state,
            name="get_current_state",
            description="Get the current session snapshot (stage, module, gym, playground).",
            args_schema=GetCurrentStateArgs,
        ),
        StructuredTool.from_function(
            coroutine=_get_mastery_progress,
            name="get_mastery_progress",
            description="Get the learner's mastery progress across learning objectives.",
            args_schema=_NoArgs,
        ),
        StructuredTool.from_function(
            coroutine=_save_user_profile,
            name="save_user_profile",
            description="Create or update the learner's profile.",
            args_schema=SaveUserProfileArgs,
        ),
        StructuredTool.from_function(
            coroutine=_save_original_problem,
            name="save_original_problem",
            description="Create or update the learner's original problem.",
            args_schema=SaveOriginalProblemArgs,
        ),
        StructuredTool.from_function(
            coroutine=_save_curriculum,
            name="save_curriculum",
            description="Create or update a curriculum for the learner.",
            args_schema=SaveCurriculumArgs,
        ),
        StructuredTool.from_function(
            coroutine=_update_session_state,
            name="update_session_state",
            description="Create or update the current session snapshot.",
            args_schema=UpdateSessionStateArgs,
        ),
        StructuredTool.from_function(
            coroutine=_save_conversation_message,
            name="save_conversation_message",
            description="Append a conversation message (idempotent by id).",
            args_schema=SaveConversationMessageArgs,
        ),
    ]

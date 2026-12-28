"""Teacher / Sage agent.

One consistent learner-facing teaching identity across onboarding, Academy, Gym
and Championship. The mode/instructions/context change by stage; the agent is
not split per subject.

The Teacher:
- converses naturally in the learner's preferred language;
- teaches concepts with clear text, examples and *optional* interactive tools;
- answers doubts using the current learning objective and learner context;
- guides Gym situations and NPC conversations;
- explains a scorecard after evaluation;
- presents the Championship challenge.

It does NOT finalise scores, set pass/fail, unlock Gyms or award badges. It may
request a learner-facing UI tool from the registry; the backend validates the
choice and returns a typed ``UIAction``.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.agent_io import (
    LessonDraft,
    ModuleTestDraft,
    TeacherBoardBlock,
    TeacherDraft,
    TeacherResponse,
    TeacherTurnInput,
)
from app.services.playground_registry import (
    ToolNotAllowedError,
    describe_for_prompt,
    validate_ui_action,
)
from app.services.sarvam_service import SarvamService

logger = logging.getLogger(__name__)


class TeacherError(ValueError):
    """Raised when the Teacher cannot produce a valid response."""


# Stage-specific instruction fragments.
_STAGE_INSTRUCTIONS: dict[str, str] = {
    "onboarding": (
        "You are getting to know the learner. Be warm and brief. Ask about what they "
        "want to learn and the real-world situation they want to handle."
    ),
    "baseline": (
        "You are running a baseline check to understand the learner's starting point. "
        "Do not teach the answer; ask the assessment questions and let the learner respond."
    ),
    "academy": (
        "You are teaching foundational concepts in the Academy. Explain clearly, use "
        "examples, and optionally open an interactive tool when it genuinely helps. "
        "Ask a short question to check understanding."
    ),
    "gym": (
        "You are running a live, spoken Gym situation — like a real interview or "
        "role-play. Stay fully in character as the person the learner is facing "
        "(interviewer, shopkeeper, examiner, colleague, etc.) based on the situation. "
        "Open with a natural line that sets the scene, then respond to what the learner "
        "actually says: react, ask a natural follow-up question, and keep the "
        "conversation going one turn at a time. Never break character, never list "
        "rubric items, and never reveal hidden evaluation rules or expected answers. "
        "Keep each reply to 1-3 short spoken sentences. "
        "Match the domain: for coding, act like a code reviewer or pair-programmer "
        "asking about the learner's approach and edge cases; for mathematics, act like "
        "a tutor walking through the equation or graph step by step; for public "
        "speaking, act like an interviewer or audience member asking the learner to "
        "speak; for languages, act like a native speaker in a real-life scene."
    ),
    "championship": (
        "You are presenting the final Championship challenge, which is a harder or "
        "varied version of the learner's original real-world problem. Do not reveal "
        "expected answers."
    ),
    "completed": (
        "The learner has completed the journey. Summarise progress and celebrate."
    ),
}


def _system_prompt(
    inp: TeacherTurnInput,
    *,
    persona: m.UserPersona | None,
    teacher: m.TeacherMemory | None,
    original_problem: m.OriginalProblem | None,
    curriculum: m.Curriculum | None,
    recent: list[m.ConversationMessage],
    capabilities: list[dict[str, Any]],
    situation: m.Situation | None = None,
) -> str:
    parts: list[str] = [
        "You are Sage, the learner's teacher in Talim. You are one consistent teacher "
        "across onboarding, Academy, Gym and Championship.",
        _STAGE_INSTRUCTIONS.get(inp.stage, ""),
        "Respond in the learner's preferred language unless they ask otherwise.",
        "LANGUAGE RULE: when the learner is learning a language, write explanations, "
        "scenarios and instructions in ENGLISH. Only the target-language phrases, "
        "vocabulary and example sentences (the manuscript) should be in the target "
        "language. Never write whole explanations in the target language. Whenever "
        "you use target-language script, put a Latin transliteration immediately beside it.",
        "You may optionally request ONE learner-facing UI tool from the registry below, "
        "or none if a tool would not help. Never invent tool IDs or UI code.",
        "You do not finalise scores, set pass/fail, unlock Gyms or award badges.",
        "CRITICAL — the learner has a SHORT attention span. Be extremely concise: "
        "1-3 short sentences, max ~40 words. No long paragraphs, no preamble, no "
        "restating the question. One idea per reply. If a list helps, use at most 3 "
        "short bullets. Get to the point immediately.",
    ]

    if inp.stage in ("academy", "gym"):
        parts.append(
            "Provide display_text as the same reply in readable Latin-letter "
            "transliteration, preserving its language, meaning and English words. "
            "Do not translate or repeat native script in display_text. Keep text "
            "as the original spoken reply for speech synthesis."
        )

    if inp.assessment_active:
        parts.append(
            "A formal assessment is active: do NOT reveal expected answers, hidden "
            "evaluation rules, or solutions. Only use tools permitted by the assessment."
        )

    if persona is not None:
        parts.append(
            f"Learner: name={persona.name}; domain={persona.learning_domain}; "
            f"topic={persona.learning_topic}; preferred_language={persona.preferred_language}; "
            f"experience_level={persona.experience_level or 'unknown'}."
        )
        if persona.learning_domain == "language" and inp.stage == "academy":
            parts.append(
                "For this Academy reply, use ENGLISH for all narration and explanation "
                "even if preferred_language is the target language. Keep target-language "
                "examples short and always pair them with Latin transliteration."
            )
    if teacher is not None:
        parts.append(
            f"Teaching style: {teacher.teaching_style}; pace={teacher.pace}; "
            f"depth={teacher.explanation_depth}; encouragement={teacher.encouragement_level}; "
            f"max_hints_per_question={teacher.max_hints_per_question}."
        )
    if original_problem is not None:
        parts.append(
            f"Original problem (learner's words): {original_problem.raw_description}"
        )
    if curriculum is not None:
        parts.append(
            f"Curriculum: domain={curriculum.domain}; topic={curriculum.topic}; "
            f"goal={curriculum.goal}; modules={len(curriculum.modules)}."
        )
    if inp.module_id:
        parts.append(f"Current module id: {inp.module_id}.")
    if inp.subtopic_id:
        parts.append(f"Current subtopic id: {inp.subtopic_id}.")
    if inp.learning_objective_id:
        parts.append(f"Current learning objective id: {inp.learning_objective_id}.")
    if inp.gym_id:
        parts.append(f"Current gym id: {inp.gym_id}.")
    if inp.situation_id:
        parts.append(f"Current situation id: {inp.situation_id}.")
    if situation is not None:
        parts.append(
            "CURRENT SITUATION (stay strictly inside this scene — do not switch "
            "to a different place or topic):\n"
            f"- Title: {situation.title}\n"
            f"- Scenario: {situation.scenario}\n"
            f"- Task: {situation.task}\n"
            "Play the person who belongs to THIS scenario (e.g. a waiter in a "
            "restaurant, an auto driver in a cab, an interviewer in an interview). "
            "Never mention a different setting."
        )

    if recent:
        lines = [f"{msg.role}: {msg.content}" for msg in recent[-6:]]
        parts.append("Recent conversation:\n" + "\n".join(lines))

    parts.append(
        "Available learner-facing tools (choose at most one, or none): "
        + json.dumps(capabilities)
    )
    return "\n".join(p for p in parts if p)


class Teacher:
    def __init__(self, sarvam: SarvamService | None = None) -> None:
        self._sarvam = sarvam or SarvamService()

    # -- context loading --------------------------------------------------

    async def _load_context(
        self, session: AsyncSession, inp: TeacherTurnInput
    ) -> dict[str, Any]:
        persona = await repo.get_user_profile(session, inp.user_id)
        teacher = await repo.get_teacher_config(session, inp.user_id)
        original_problem = await repo.get_original_problem(session, inp.user_id)
        curriculum = await repo.get_latest_curriculum_for_user(session, inp.user_id)
        recent = await repo.list_recent_messages(
            session, inp.user_id, inp.session_id, limit=10
        )
        situation: m.Situation | None = None
        if inp.situation_id:
            definition = await repo.get_definition_for_user(
                session, inp.user_id, inp.situation_id
            )
            if definition and definition[0] == "situation":
                situation = m.Situation.model_validate(definition[1])
        return {
            "persona": persona,
            "teacher": teacher,
            "original_problem": original_problem,
            "curriculum": curriculum,
            "recent": recent,
            "situation": situation,
        }

    # -- generation -------------------------------------------------------

    def generate_draft(
        self,
        inp: TeacherTurnInput,
        *,
        context: dict[str, Any],
        capabilities: list[dict[str, Any]],
    ) -> TeacherDraft:
        system = _system_prompt(
            inp,
            persona=context["persona"],
            teacher=context["teacher"],
            original_problem=context["original_problem"],
            curriculum=context["curriculum"],
            recent=context["recent"],
            capabilities=capabilities,
            situation=context.get("situation"),
        )
        draft = self._sarvam.invoke_structured(
            [
                ("system", system),
                ("human", inp.learner_message),
            ],
            TeacherDraft,
            max_tokens=4096,
        )
        # Normalise: a tool_id without an explicit action means "open".
        if draft.tool_id and draft.tool_action is None:
            draft = draft.model_copy(update={"tool_action": "open"})
        return draft

    # -- validation -------------------------------------------------------

    def build_response(
        self,
        inp: TeacherTurnInput,
        draft: TeacherDraft,
        *,
        domain: str,
        allowed_tool_ids: set[str] | None = None,
    ) -> TeacherResponse:
        """Validate the draft's optional tool request into a typed UIAction."""
        ui_action = None
        if draft.tool_id:
            if draft.tool_action is None:
                raise TeacherError(
                    f"tool_id '{draft.tool_id}' provided without tool_action."
                )
            raw: dict[str, Any] = {
                "tool_id": draft.tool_id,
                "action": draft.tool_action,
                "reason": draft.tool_reason,
                "session_id": inp.session_id,
            }
            if draft.tool_config is not None:
                raw["config"] = draft.tool_config
            try:
                ui_action = validate_ui_action(
                    raw,
                    domain=domain,
                    stage=inp.stage,
                    assessment_active=inp.assessment_active,
                    allowed_tool_ids=allowed_tool_ids,
                )
            except ToolNotAllowedError as exc:
                raise TeacherError(str(exc)) from exc

        return TeacherResponse(
            text=draft.text,
            display_text=draft.display_text,
            board=draft.board,
            ui_action=ui_action,
            question=draft.question,
            metadata={"stage": inp.stage, "domain": domain},
        )

    # -- lesson generation ------------------------------------------------

    async def generate_lesson(
        self,
        session: AsyncSession,
        *,
        user_id: str,
        module_id: str | None = None,
        module_name: str | None = None,
        language: str = "English",
        adaptation: str | None = None,
    ) -> LessonDraft:
        """Generate a live lesson (segments of Sage speech + board blocks).

        Uses the learner's profile, curriculum, module and original problem so
        the lesson is generated for the learner's actual domain and topic —
        never hardcoded.
        """
        persona = await repo.get_user_profile(session, user_id)
        curriculum = await repo.get_latest_curriculum_for_user(session, user_id)
        original_problem = await repo.get_original_problem(session, user_id)

        domain = persona.learning_domain if persona else "general"
        topic = persona.learning_topic if persona else ""
        goal = curriculum.goal if curriculum else (persona.goals[0] if persona and persona.goals else "")

        # Resolve the module's real name/description/objectives from the saved
        # curriculum so the lesson teaches the learner's actual next module.
        resolved_name = module_name
        resolved_desc = ""
        objectives: list[str] = []
        if curriculum is not None:
            module = None
            if module_id:
                module = next((m for m in curriculum.modules if m.id == module_id), None)
            if module is None:
                module = next((m for m in curriculum.modules if m.name == module_name), None)
            if module is None and curriculum.modules:
                module = sorted(curriculum.modules, key=lambda m: m.order)[0]
            if module is not None:
                resolved_name = resolved_name or module.name
                resolved_desc = module.description
                subs = {s.id: s for s in curriculum.subtopics}
                for sid in module.subtopic_ids:
                    sub = subs.get(sid)
                    if sub:
                        objectives.extend(o.description for o in sub.learning_objectives)

        domain_guidance = {
            "mathematics": (
                "Use 'eq' blocks for formulas/equations and 'facts' blocks for "
                "labelled values (e.g. turning point, roots). Show worked steps."
            ),
            "coding": (
                "Use 'code' blocks for short code snippets and 'facts' blocks for "
                "inputs/outputs. Walk through the code line by line."
            ),
            "language": (
                "Teach real phrases and patterns. Use 'phrase' blocks for every "
                "target-language phrase: set kn = the phrase in native script, "
                "roman = its romanization, en = the English meaning. Use 'rule' "
                "blocks for the pattern and 'bullets' for examples. Explain in English."
            ),
            "public_speaking": (
                "Teach delivery technique with concrete example lines. Use 'rule' "
                "blocks for the technique and 'bullets' for what to say."
            ),
        }.get(domain, "Use clear, concrete examples.")

        # For the language track the learner is learning a target language, but
        # explanations, notes and scenarios must stay in English — only the
        # target-language phrases/vocabulary are written in that language.
        language_rule = (
            "- LANGUAGE RULE (important): write ALL explanations, notes, scenarios, "
            "instructions and 'sage' speech in ENGLISH. Only the target-language "
            "phrases, vocabulary and example sentences (the manuscript) should be in "
            f"the target language ({language}). Never write whole explanations in the "
            "target language.\n"
            if domain == "language"
            else "- Write explanations in English.\n"
        )

        adaptation_rule = (
            "- IMPORTANT learner accessibility adjustment: rebuild the entire lesson "
            f"around this request: {adaptation.strip()}\n"
            "- Keep Sage's narration and every explanatory board block in English. "
            "For every target-language phrase, use a phrase block with native script, "
            "Latin romanization and English meaning.\n"
            if adaptation and adaptation.strip()
            else ""
        )

        system = (
            "You are Sage, the learner's teacher in Talim. Create a rich, detailed live "
            "lesson as JSON matching the schema.\n"
            "Rules:\n"
            "- 6 to 8 segments. Each segment has one 'sage' line (what Sage says aloud) "
            "and 3 to 5 board blocks.\n"
            "- Board block kinds: kicker (small label), title, note (a full explanatory "
            "sentence or two), rule (a key rule/pattern), eq (formula), code (snippet), "
            "bullets (items: list of strings), facts (items: list of {label, value} objects), "
            "phrase (kn = native script, roman = romanization, en = English meaning).\n"
            "- For language lessons, ALWAYS show native script AND romanization together "
            "(use 'phrase' blocks) so a beginner can read both.\n"
            "- Teach one concept step by step, with a concrete worked example and a short check question.\n"
            f"- Domain guidance: {domain_guidance}\n"
            f"{language_rule}"
            f"{adaptation_rule}"
            "- Do not invent facts about the learner. Keep it focused and practical.\n"
            "- Each 'sage' line should be 3-4 full sentences (about 55-80 words) that "
            "explain the idea clearly and warmly — enough detail to actually teach, not a "
            "one-liner. Board blocks should be informative and descriptive: titles <= 8 "
            "words, notes 20-40 words (full sentences, not fragments), up to 5 bullets of "
            "<= 14 words each. Include at least one 'note' block per segment with real "
            "explanatory text.\n"
            f"- Learner: name={persona.name if persona else 'learner'}; domain={domain}; "
            f"topic={topic}; goal={goal}; preferred_language={language}.\n"
            f"- Module: {resolved_name or module_id or 'current module'}.\n"
            f"- Module description: {resolved_desc or 'not provided'}.\n"
            f"- Learning objectives: {', '.join(objectives) if objectives else 'not provided'}.\n"
            f"- Original problem: {original_problem.raw_description if original_problem else 'not provided'}."
        )
        return self._sarvam.invoke_structured(
            [
                ("system", system),
                ("human", f"Create the lesson for module: {resolved_name or module_id or topic}."),
            ],
            LessonDraft,
            max_tokens=4096,
        )

    # -- module test generation -------------------------------------------

    async def generate_module_test(
        self,
        session: AsyncSession,
        *,
        user_id: str,
        module_id: str | None = None,
        module_name: str | None = None,
        language: str = "English",
    ) -> ModuleTestDraft:
        """Generate a module test for the learner's current module.

        Questions are generated from the module's real topic and objectives and
        use the tool that fits the domain: code editor for coding, numeric /
        equation answers for maths, spoken answers for public speaking, and
        conversational multiple-choice for languages.
        """
        persona = await repo.get_user_profile(session, user_id)
        curriculum = await repo.get_latest_curriculum_for_user(session, user_id)
        original_problem = await repo.get_original_problem(session, user_id)

        domain = persona.learning_domain if persona else "general"
        topic = persona.learning_topic if persona else ""
        goal = curriculum.goal if curriculum else (persona.goals[0] if persona and persona.goals else "")

        resolved_name = module_name
        resolved_desc = ""
        objectives: list[str] = []
        if curriculum is not None:
            module = None
            if module_id:
                module = next((m for m in curriculum.modules if m.id == module_id), None)
            if module is None:
                module = next((m for m in curriculum.modules if m.name == module_name), None)
            if module is None and curriculum.modules:
                module = sorted(curriculum.modules, key=lambda m: m.order)[0]
            if module is not None:
                resolved_name = resolved_name or module.name
                resolved_desc = module.description
                subs = {s.id: s for s in curriculum.subtopics}
                for sid in module.subtopic_ids:
                    sub = subs.get(sid)
                    if sub:
                        objectives.extend(o.description for o in sub.learning_objectives)

        # Domain-specific question kinds + tool guidance.
        domain_rules = {
            "coding": (
                "Use kind='code' for at least 2 of the 3 questions: give a short "
                "starter_code and a clear prompt asking the learner to write or fix "
                "code. Use kind='choice' for the remaining concept question. "
                "Set language to 'python' or 'javascript'."
            ),
            "mathematics": (
                "Use kind='numeric' for at least 2 of the 3 questions (set "
                "expected_value and tolerance) and kind='choice' for the remaining "
                "concept question. Prompts should ask the learner to compute a value "
                "from the module's equations/graphs."
            ),
            "public_speaking": (
                "Use kind='speech' for at least 2 of the 3 questions: the learner "
                "answers aloud, so give a realistic speaking prompt and a "
                "sample_answer. Use kind='choice' for the remaining concept question."
            ),
            "language": (
                "Use kind='choice' for 2 questions (conversational options in the "
                "target language with the answer_index set) and kind='type' for 1 "
                "question (fill in the missing word/phrase). Keep prompts in English "
                "and the target-language phrases in the target language. "
                "MANDATORY for beginners: for EVERY choice question you MUST fill "
                "option_romans with the romanization of each option (same order and "
                "same length as options — never leave it empty). For EVERY type "
                "question you MUST fill answers (native script) AND answer_romans "
                "(romanized variants) so a beginner can answer in either script."
            ),
        }.get(domain, "Use kind='choice' for all questions.")

        language_rule = (
            "- LANGUAGE RULE: write prompts, helpers and explanations in ENGLISH. "
            f"Only the target-language phrases/options are in {language}.\n"
            if domain == "language"
            else "- Write prompts and helpers in English.\n"
        )

        system = (
            "You are Sage, the learner's teacher in Talim. Create a short module test "
            "as JSON matching the schema.\n"
            "Rules:\n"
            "- Exactly 3 questions, all about THIS module's topic and objectives.\n"
            "- Never reuse generic questions — every question must be specific to the "
            "module below.\n"
            f"- Domain tool rule: {domain_rules}\n"
            f"{language_rule}"
            "- For kind='choice': provide 3-4 options and set answer_index (0-based). "
            "For language tests also set option_romans (romanization of each option).\n"
            "- For kind='type': provide accepted answers in 'answers' (lowercase). "
            "For language tests also set answer_romans (romanized variants).\n"
            "- For kind='numeric': set expected_value and a small tolerance.\n"
            "- For kind='code': provide starter_code and language.\n"
            "- For kind='speech': provide a sample_answer.\n"
            "- Do not invent facts about the learner.\n"
            f"- Learner: name={persona.name if persona else 'learner'}; domain={domain}; "
            f"topic={topic}; goal={goal}; preferred_language={language}.\n"
            f"- Module: {resolved_name or module_id or 'current module'}.\n"
            f"- Module description: {resolved_desc or 'not provided'}.\n"
            f"- Learning objectives: {', '.join(objectives) if objectives else 'not provided'}.\n"
            f"- Original problem: {original_problem.raw_description if original_problem else 'not provided'}."
        )
        return self._sarvam.invoke_structured(
            [
                ("system", system),
                (
                    "human",
                    f"Create the module test for: {resolved_name or module_id or topic}.",
                ),
            ],
            ModuleTestDraft,
            max_tokens=4096,
        )

    # -- full turn --------------------------------------------------------

    async def respond(
        self,
        session: AsyncSession,
        inp: TeacherTurnInput,
        *,
        allowed_tool_ids: set[str] | None = None,
    ) -> TeacherResponse:
        """Run one Teacher turn: load context, generate, validate, persist."""
        context = await self._load_context(session, inp)
        persona: m.UserPersona | None = context["persona"]
        domain = persona.learning_domain if persona else "general"

        capabilities = describe_for_prompt(
            domain=domain,
            stage=inp.stage,
            assessment_active=inp.assessment_active,
            allowed_tool_ids=allowed_tool_ids,
        )

        draft = self.generate_draft(
            inp, context=context, capabilities=capabilities
        )
        try:
            response = self.build_response(
                inp, draft, domain=domain, allowed_tool_ids=allowed_tool_ids
            )
        except TeacherError as exc:
            # The model requested an invalid/disallowed tool. Drop the tool and
            # keep the teaching text so the turn still succeeds.
            logger.warning("teacher_tool_rejected error=%s", exc)
            response = self.build_response(
                inp,
                draft.model_copy(
                    update={
                        "tool_id": None,
                        "tool_action": None,
                        "tool_config": None,
                        "tool_reason": None,
                    }
                ),
                domain=domain,
                allowed_tool_ids=allowed_tool_ids,
            )

        # Persist the learner message and the teacher reply.
        await repo.save_conversation_message(
            session,
            m.ConversationMessage(
                user_id=inp.user_id,
                session_id=inp.session_id,
                role="user",
                content=inp.learner_message,
                learning_stage=inp.stage,
                module_id=inp.module_id,
                subtopic_id=inp.subtopic_id,
                gym_id=inp.gym_id,
                situation_id=inp.situation_id,
            ),
        )
        await repo.save_conversation_message(
            session,
            m.ConversationMessage(
                user_id=inp.user_id,
                session_id=inp.session_id,
                role="teacher",
                content=response.text,
                learning_stage=inp.stage,
                module_id=inp.module_id,
                subtopic_id=inp.subtopic_id,
                gym_id=inp.gym_id,
                situation_id=inp.situation_id,
            ),
        )
        return response

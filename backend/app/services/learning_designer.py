"""Learning Designer agent.

Creates and maintains the learner's structured learning plan. Invoked after
onboarding or when a plan genuinely needs revision — not on every chat turn.

It reads the learner profile and original problem, asks Sarvam for a structured
``LearningPlanDraft`` (nested, so the model does not invent cross-reference
keys), flattens it into the canonical memory models, validates every reference
and playground type against the registry, and persists the result.
"""

from __future__ import annotations

import json
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import memory_repo as repo
from app.schemas import memory as m
from app.schemas.agent_io import LearningDesignerInput, LearningDesignerOutput
from app.schemas.learning_plan_draft import (
    AssessmentDraft,
    LearningPlanDraft,
    SituationDraft,
)
from app.services.playground_registry import all_capabilities
from app.services.sarvam_service import SarvamService
from app.services.reset_service import reset_generated_plan_data

logger = logging.getLogger(__name__)


class LearningDesignerError(ValueError):
    """Raised when the generated plan fails validation."""


# Playground types that map to real frontend capabilities.
SUPPORTED_PLAYGROUND_TYPES: dict[str, str] = {
    "math_graphical": "lesson.graph / studio.maths",
    "math_numerical": "lesson.solve / studio.maths",
    "coding_editor": "lesson.code / studio.coding",
    "language_conversation": "gym.kannada_round",
    "public_speaking": "gym.public_speaking_round",
    "general": "text teaching (no special playground)",
}

# Sensible default playground per domain when the model leaves it as "general".
_DOMAIN_DEFAULT_PLAYGROUND: dict[str, str] = {
    "mathematics": "math_graphical",
    "coding": "coding_editor",
    "language": "language_conversation",
    "public_speaking": "public_speaking",
}


def _resolve_playground_type(domain: str, draft_type: str) -> str:
    if draft_type and draft_type != "general":
        return draft_type
    return _DOMAIN_DEFAULT_PLAYGROUND.get(domain, "general")


def _system_prompt(inp: LearningDesignerInput) -> str:
    caps = [
        {
            "tool_id": c.tool_id,
            "description": c.description,
            "domains": sorted(c.domains),
            "stages": sorted(c.allowed_stages),
        }
        for c in all_capabilities()
    ]
    return (
        "You are the Learning Designer for Talim. Produce a structured learning plan "
        "as JSON matching the provided schema.\n"
        "Rules:\n"
        "- Use short slug keys for objectives and subtopics (e.g. 'obj_graph', 'sub_1').\n"
        "- EVERY subtopic MUST reference at least one objective key in objective_keys. "
        "Create the objectives list first, then reference those keys from subtopics, "
        "assessments, gyms and situations.\n"
        "- Build a complete learning path, not just a single sample lesson: normally "
        "include several sequential modules and several distinct practical Gyms. "
        "Choose their counts based on the learner's goal and its complexity; they "
        "do not have to match and there is no fixed count. Each Gym must contain "
        "at least one playable situation. Use a single module or Gym only when the "
        "learner's request is genuinely that narrow.\n"
        "- Situations are nested inside gyms; each situation carries its own assessment. "
        "Do not invent cross-reference keys for gyms, situations or assessments.\n"
        "- Academy assessments (stage='academy') test understanding of taught concepts. "
        "Gym assessments (stage='gym') are practical, situational challenges. Keep them distinct.\n"
        "- Supported playground_type values: "
        + ", ".join(sorted(SUPPORTED_PLAYGROUND_TYPES))
        + ".\n"
        "- Do not invent unsupported playground types or UI code.\n"
        "- Connect the championship to the learner's original problem; make it a harder or "
        "varied version of that problem.\n"
        "- Do not fabricate learner details that were not provided.\n"
        f"- Available frontend capabilities: {json.dumps(caps)}\n"
        f"- Learner domain: {inp.domain}; topic: {inp.topic}; goal: {inp.goal}; "
        f"preferred language: {inp.preferred_language}; "
        f"experience level: {inp.experience_level or 'unknown'}.\n"
        f"- Original problem: {inp.original_problem_description or 'not provided'}."
    )


class LearningDesigner:
    def __init__(self, sarvam: SarvamService | None = None) -> None:
        self._sarvam = sarvam or SarvamService()

    # -- generation -------------------------------------------------------

    def generate_draft(self, inp: LearningDesignerInput) -> LearningPlanDraft:
        """Ask Sarvam for a structured learning plan draft."""
        return self._sarvam.invoke_structured(
            [
                ("system", _system_prompt(inp)),
                ("human", f"Create the learning plan for {inp.domain} / {inp.topic}."),
            ],
            LearningPlanDraft,
            max_tokens=16384,
        )

    # -- validation + resolution -----------------------------------------

    def build_plan(
        self, inp: LearningDesignerInput, draft: LearningPlanDraft
    ) -> LearningDesignerOutput:
        """Flatten the nested draft into canonical models, validating references."""
        if draft.domain != inp.domain:
            raise LearningDesignerError(
                f"Draft domain '{draft.domain}' does not match input '{inp.domain}'."
            )

        # 1. Objectives
        obj_ids: dict[str, str] = {}
        objectives: list[m.LearningObjective] = []
        for o in draft.objectives:
            if o.key in obj_ids:
                raise LearningDesignerError(f"Duplicate objective key: {o.key}")
            obj = m.LearningObjective(description=o.description)
            obj_ids[o.key] = obj.id
            objectives.append(obj)

        def _resolve_objectives(keys: list[str], where: str) -> list[str]:
            out: list[str] = []
            for k in keys:
                if k not in obj_ids:
                    raise LearningDesignerError(
                        f"Unknown objective key '{k}' referenced by {where}."
                    )
                out.append(obj_ids[k])
            return out

        # 2. Subtopics
        sub_ids: dict[str, str] = {}
        subtopics: list[m.SubTopic] = []
        for s in draft.subtopics:
            if s.key in sub_ids:
                raise LearningDesignerError(f"Duplicate subtopic key: {s.key}")
            resolved_obj_ids = _resolve_objectives(
                s.objective_keys, f"subtopic '{s.key}'"
            )
            # Fallback: if the model omitted objective keys for a subtopic,
            # synthesize one from the subtopic description so mastery tracking
            # and the Curriculum screen always have an objective to show.
            if not resolved_obj_ids:
                fallback_obj = m.LearningObjective(
                    description=s.description or f"Understand {s.name}"
                )
                objectives.append(fallback_obj)
                resolved_obj_ids = [fallback_obj.id]
            sub = m.SubTopic(
                name=s.name,
                description=s.description,
                prerequisites=[],
                learning_objectives=[
                    next(o for o in objectives if o.id == oid)
                    for oid in resolved_obj_ids
                ],
                recommended_playground=s.recommended_playground,
            )
            sub_ids[s.key] = sub.id
            subtopics.append(sub)

        for s, sub in zip(draft.subtopics, subtopics):
            for pk in s.prerequisite_keys:
                if pk not in sub_ids:
                    raise LearningDesignerError(
                        f"Unknown subtopic prerequisite key '{pk}'."
                    )
            sub.prerequisites = [sub_ids[pk] for pk in s.prerequisite_keys]

        # 3. Modules
        modules: list[m.Module] = []
        for mod in draft.modules:
            for sk in mod.subtopic_keys:
                if sk not in sub_ids:
                    raise LearningDesignerError(
                        f"Unknown subtopic key '{sk}' in module '{mod.key}'."
                    )
            module_subtopics = [sub_ids[sk] for sk in mod.subtopic_keys]
            if not module_subtopics:
                # Some model drafts omit the link entirely. Give the module an
                # objective so its lesson and mastery can still progress.
                sub = m.SubTopic(
                    name=mod.name,
                    description=mod.description,
                    learning_objectives=[m.LearningObjective(description=mod.description or f"Understand {mod.name}")],
                )
                subtopics.append(sub)
                module_subtopics = [sub.id]
            modules.append(
                m.Module(
                    name=mod.name,
                    description=mod.description,
                    order=mod.order,
                    subtopic_ids=module_subtopics,
                )
            )

        # Fallback: if the model omitted modules, synthesize one per subtopic.
        if not modules and subtopics:
            for idx, (s, sub) in enumerate(zip(draft.subtopics, subtopics), start=1):
                modules.append(
                    m.Module(
                        name=s.name,
                        description=s.description,
                        order=idx,
                        subtopic_ids=[sub.id],
                    )
                )

        if not modules:
            raise LearningDesignerError("The learning plan needs at least one module.")
        if not draft.gyms or any(not gym.situations for gym in draft.gyms):
            raise LearningDesignerError("The learning plan needs at least one Gym, and every Gym needs a situation.")

        # Helper to build an Assessment from a draft
        def _build_assessment(a: AssessmentDraft, where: str) -> m.Assessment:
            items = [
                m.AssessmentItem(
                    prompt=it.prompt,
                    response_type=it.response_type,
                    learning_objective_ids=_resolve_objectives(
                        it.objective_keys, f"{where} item"
                    ),
                    max_score=it.max_score,
                    evaluation_config=it.evaluation_config,
                )
                for it in a.items
            ]
            rubric = [
                m.RubricCriterion(
                    name=r.name,
                    description=r.description,
                    weight=r.weight,
                    max_score=r.max_score,
                )
                for r in a.rubric
            ]
            return m.Assessment(
                title=a.title,
                stage=a.stage,
                instructions=a.instructions,
                items=items,
                rubric=rubric,
                pass_score=a.pass_score,
                max_hints=a.max_hints,
                time_limit_seconds=a.time_limit_seconds,
                learning_objective_ids=_resolve_objectives(
                    a.objective_keys, where
                ),
            )

        def _situation_assessment(
            s: SituationDraft, stage: str, where: str
        ) -> m.Assessment:
            """Use the situation's assessment, or synthesize a minimal one."""
            if s.assessment is not None:
                if s.assessment.stage != stage:
                    raise LearningDesignerError(
                        f"{where} assessment must have stage='{stage}'."
                    )
                asmt = _build_assessment(s.assessment, where)
                # Guarantee the evaluator always has something to grade against.
                if not asmt.items:
                    asmt.items = [
                        m.AssessmentItem(
                            prompt=s.task,
                            response_type="text",
                            learning_objective_ids=_resolve_objectives(
                                s.objective_keys, where
                            ),
                        )
                    ]
                if not asmt.rubric:
                    asmt.rubric = [
                        m.RubricCriterion(
                            name="Task completion",
                            description="Completes the situation task.",
                            weight=1.0,
                            max_score=1.0,
                        )
                    ]
                return asmt
            # Fallback: a single text item + one rubric criterion.
            return m.Assessment(
                title=f"{s.title} assessment",
                stage=stage,
                instructions=s.task,
                items=[
                    m.AssessmentItem(
                        prompt=s.task,
                        response_type="text",
                        learning_objective_ids=_resolve_objectives(
                            s.objective_keys, where
                        ),
                    )
                ],
                rubric=[
                    m.RubricCriterion(
                        name="Task completion",
                        description="Completes the situation task.",
                        weight=1.0,
                        max_score=1.0,
                    )
                ],
                pass_score=0.6,
                learning_objective_ids=_resolve_objectives(s.objective_keys, where),
            )

        # 4. Academy assessments
        assessments: list[m.Assessment] = []
        for a in draft.academy_assessments:
            if a.stage != "academy":
                raise LearningDesignerError(
                    f"academy_assessments entry '{a.title}' must have stage='academy'."
                )
            assessments.append(_build_assessment(a, f"academy assessment '{a.title}'"))

        # 5. Gyms + nested situations + badges
        gyms: list[m.GymDefinition] = []
        situations: list[m.Situation] = []
        badges: list[m.BadgeDefinition] = []
        gym_id_by_order: dict[int, str] = {}

        for g in draft.gyms:
            if g.order in gym_id_by_order:
                raise LearningDesignerError(f"Duplicate gym order: {g.order}")
            # Synthesize a badge when the model omitted it.
            if g.badge is not None:
                badge = m.BadgeDefinition(
                    name=g.badge.name,
                    description=g.badge.description,
                    image_id=g.badge.image_id,
                )
            else:
                badge = m.BadgeDefinition(
                    name=f"{g.title} badge",
                    description=f"Cleared {g.title}",
                )
            badges.append(badge)

            gym = m.GymDefinition(
                title=g.title,
                description=g.description,
                order=g.order,
                learning_objective_ids=_resolve_objectives(
                    g.objective_keys, f"gym '{g.title}'"
                ),
                situation_ids=[],
                prerequisite_gym_ids=[],
                badge_id=badge.id,
                map_position=g.map_position,
            )
            gym_id_by_order[g.order] = gym.id

            for s in g.situations:
                pg_type = _resolve_playground_type(
                    draft.domain, s.playground.playground_type
                )
                if pg_type not in SUPPORTED_PLAYGROUND_TYPES:
                    raise LearningDesignerError(
                        f"Situation '{s.title}' uses unsupported playground_type "
                        f"'{pg_type}'."
                    )
                asmt = _situation_assessment(s, "gym", f"situation '{s.title}'")
                assessments.append(asmt)
                sit = m.Situation(
                    gym_id=gym.id,
                    title=s.title,
                    description=s.description,
                    scenario=s.scenario,
                    task=s.task,
                    difficulty=s.difficulty,
                    learning_objective_ids=_resolve_objectives(
                        s.objective_keys, f"situation '{s.title}'"
                    ),
                    assessment_id=asmt.id,
                    playground=m.PlaygroundConfig(
                        template_id=s.playground.template_id,
                        playground_type=pg_type,
                        initial_data=s.playground.initial_data,
                        settings=s.playground.settings,
                    ),
                )
                situations.append(sit)
                gym.situation_ids.append(sit.id)

            gyms.append(gym)

        # Resolve gym prerequisites by order
        for g, gym in zip(draft.gyms, gyms):
            for order in g.prerequisite_gym_orders:
                if order not in gym_id_by_order:
                    raise LearningDesignerError(
                        f"Gym '{g.title}' references unknown prerequisite gym order {order}."
                    )
            gym.prerequisite_gym_ids = [
                gym_id_by_order[o] for o in g.prerequisite_gym_orders
            ]

        # 6. Championship
        championship: m.ChampionshipMemory | None = None
        if draft.championship is not None:
            ch_s = draft.championship.situation
            ch_pg_type = _resolve_playground_type(
                draft.domain, ch_s.playground.playground_type
            )
            if ch_pg_type not in SUPPORTED_PLAYGROUND_TYPES:
                raise LearningDesignerError(
                    "Championship situation uses unsupported playground_type "
                    f"'{ch_pg_type}'."
                )
            ch_asmt = _situation_assessment(
                ch_s, "championship", "championship situation"
            )
            assessments.append(ch_asmt)
            ch_sit = m.Situation(
                gym_id="",  # championship is not inside a gym
                title=ch_s.title,
                description=ch_s.description,
                scenario=ch_s.scenario,
                task=ch_s.task,
                difficulty=ch_s.difficulty,
                learning_objective_ids=_resolve_objectives(
                    ch_s.objective_keys, "championship situation"
                ),
                assessment_id=ch_asmt.id,
                playground=m.PlaygroundConfig(
                    template_id=ch_s.playground.template_id,
                    playground_type=ch_pg_type,
                    initial_data=ch_s.playground.initial_data,
                    settings=ch_s.playground.settings,
                ),
            )
            situations.append(ch_sit)
            championship = m.ChampionshipMemory(
                user_id=inp.user_id,
                original_problem_id=inp.original_problem_id or "",
                unlocked=False,
                challenge_situation_id=ch_sit.id,
                assessment_id=ch_asmt.id,
            )

        # 7. Curriculum
        curriculum = m.Curriculum(
            domain=draft.domain,
            topic=draft.topic,
            goal=draft.goal,
            prerequisites=draft.prerequisites,
            modules=modules,
            subtopics=subtopics,
            assessment_ids=[a.id for a in assessments],
            gym_ids=[g.id for g in gyms],
            pass_criteria=draft.pass_criteria,
        )

        return LearningDesignerOutput(
            curriculum=curriculum,
            assessments=assessments,
            gyms=gyms,
            situations=situations,
            badge_definitions=badges,
            championship=championship,
            notes=draft.notes,
        )

    # -- persistence ------------------------------------------------------

    async def persist(
        self, session: AsyncSession, user_id: str, plan: LearningDesignerOutput
    ) -> LearningDesignerOutput:
        """Persist the validated plan. Caller controls the transaction."""
        await repo.save_curriculum(session, user_id, plan.curriculum)
        for a in plan.assessments:
            await repo.save_definition(session, user_id, "assessment", a)
        for g in plan.gyms:
            await repo.save_definition(session, user_id, "gym", g)
        for s in plan.situations:
            await repo.save_definition(session, user_id, "situation", s)
        for b in plan.badge_definitions:
            await repo.save_definition(session, user_id, "badge", b)
        if plan.championship is not None:
            await repo.save_championship(session, plan.championship)
        return plan

    # -- full flow --------------------------------------------------------

    def _repair_draft(
        self, inp: LearningDesignerInput, draft: LearningPlanDraft, error: str
    ) -> LearningPlanDraft:
        """Ask the model to fix validation errors in its draft."""
        return self._sarvam.invoke_structured(
            [
                ("system", _system_prompt(inp)),
                (
                    "human",
                    "Your previous plan failed validation with this error:\n"
                    f"{error}\n\n"
                    "Return a corrected plan. Every objective key referenced by a "
                    "subtopic, module, assessment item, gym or situation MUST exist in "
                    "the objectives list. Every subtopic key referenced by a module MUST "
                    "exist in the subtopics list. Every prerequisite gym order MUST exist "
                    "in the gyms list.\n\n"
                    f"Previous plan JSON:\n{draft.model_dump_json()}",
                ),
            ],
            LearningPlanDraft,
            max_tokens=16384,
        )

    async def run(
        self,
        session: AsyncSession,
        inp: LearningDesignerInput,
        *,
        max_attempts: int = 3,
    ) -> LearningDesignerOutput:
        """Generate, validate and persist a learning plan (bounded repair loop)."""
        draft = self.generate_draft(inp)
        last_error: str | None = None
        for attempt in range(max_attempts):
            try:
                plan = self.build_plan(inp, draft)
                # A one-item draft can be valid, but often reflects the model
                # stopping at the minimum rather than designing a full path.
                # Ask once for a fuller path; never discard a valid plan if the
                # optional expansion fails or would reduce either count.
                if len(plan.curriculum.modules) == 1 or len(plan.gyms) == 1:
                    try:
                        expanded = self._repair_draft(
                            inp,
                            draft,
                            "The plan is very short. If the learner's goal warrants it, "
                            "expand it into multiple sequential modules and multiple "
                            "distinct playable Gyms; choose counts appropriate to the "
                            "goal rather than using a fixed number. Keep all existing "
                            "content, and keep a single item only for a genuinely narrow request.",
                        )
                        candidate = self.build_plan(inp, expanded)
                        if (
                            len(candidate.curriculum.modules) >= len(plan.curriculum.modules)
                            and len(candidate.gyms) >= len(plan.gyms)
                            and (
                                len(candidate.curriculum.modules) > len(plan.curriculum.modules)
                                or len(candidate.gyms) > len(plan.gyms)
                            )
                        ):
                            plan = candidate
                    except Exception as exc:  # noqa: BLE001 - expansion is optional
                        logger.warning("learning_designer_expansion_failed error=%s", exc)
                # Replace only after a complete plan has been validated, in the
                # same transaction as persistence. A failed generation keeps
                # the learner's current plan and progress intact.
                if inp.replace_existing:
                    await reset_generated_plan_data(session, inp.user_id)
                await self.persist(session, inp.user_id, plan)
                return plan
            except LearningDesignerError as exc:
                last_error = str(exc)
                logger.warning(
                    "learning_designer_validation_failed attempt=%s error=%s",
                    attempt + 1,
                    last_error,
                )
                if attempt + 1 < max_attempts:
                    draft = self._repair_draft(inp, draft, last_error)
        raise LearningDesignerError(
            f"Learning plan failed validation after {max_attempts} attempts: {last_error}"
        )

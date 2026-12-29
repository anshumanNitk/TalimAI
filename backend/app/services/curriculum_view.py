"""Read-only view builders for the Curriculum and Gym Village screens.

These adapt the canonical learner-memory models into the shapes the frontend
renders. Private evaluation data (``evaluation_config``) is never included, so
expected answers never reach the browser.
"""

from __future__ import annotations

from typing import Any

from app.schemas import memory as m


def public_assessment(a: m.Assessment) -> dict[str, Any]:
    """Assessment fields that are safe to send to the browser.

    Deliberately omits ``evaluation_config`` (expected answers / hidden rules).
    """
    return {
        "id": a.id,
        "title": a.title,
        "stage": a.stage,
        "instructions": a.instructions,
        "pass_score": a.pass_score,
        "max_hints": a.max_hints,
        "time_limit_seconds": a.time_limit_seconds,
        "learning_objective_ids": list(a.learning_objective_ids),
        "items": [
            {
                "id": it.id,
                "prompt": it.prompt,
                "response_type": it.response_type,
                "max_score": it.max_score,
                "learning_objective_ids": list(it.learning_objective_ids),
            }
            for it in a.items
        ],
        "rubric": [
            {
                "id": r.id,
                "name": r.name,
                "weight": r.weight,
                "max_score": r.max_score,
            }
            for r in a.rubric
        ],
    }


def build_curriculum_view(
    curriculum: m.Curriculum,
    mastery: list[m.MasteryProgress],
    assessments: dict[str, m.Assessment],
    completed_module_ids: set[str] | None = None,
) -> dict[str, Any]:
    """Adapt a saved ``Curriculum`` into the Curriculum screen payload."""
    mastery_by_obj = {mp.learning_objective_id: mp for mp in mastery}
    subtopics_by_id = {s.id: s for s in curriculum.subtopics}

    modules_out: list[dict[str, Any]] = []
    for mod in sorted(curriculum.modules, key=lambda x: x.order):
        subs = [subtopics_by_id[sid] for sid in mod.subtopic_ids if sid in subtopics_by_id]
        subtopics_out: list[dict[str, Any]] = []
        all_objectives: list[dict[str, Any]] = []
        for sub in subs:
            objs: list[dict[str, Any]] = []
            for obj in sub.learning_objectives:
                mp = mastery_by_obj.get(obj.id)
                entry = {
                    "id": obj.id,
                    "description": obj.description,
                    "mastery_status": mp.status if mp else "not_started",
                    "mastery_score": mp.mastery_score if mp else 0.0,
                }
                objs.append(entry)
                all_objectives.append(entry)
            subtopics_out.append(
                {
                    "id": sub.id,
                    "name": sub.name,
                    "description": sub.description,
                    "recommended_playground": sub.recommended_playground,
                    "prerequisites": list(sub.prerequisites),
                    "objectives": objs,
                }
            )

        scores = [o["mastery_score"] for o in all_objectives]
        module_mastery = round(sum(scores) / len(scores), 4) if scores else 0.0
        if mod.id in (completed_module_ids or set()) or (
            not completed_module_ids
            and all_objectives
            and all(o["mastery_status"] == "mastered" for o in all_objectives)
        ):
            status = "completed"
        elif any(o["mastery_status"] != "not_started" for o in all_objectives):
            status = "in_progress"
        else:
            status = "not_started"

        modules_out.append(
            {
                "id": mod.id,
                "name": mod.name,
                "description": mod.description,
                "order": mod.order,
                "subtopics": subtopics_out,
                "objectives": all_objectives,
                "mastery": module_mastery,
                "status": status,
            }
        )

    academy_assessments = [
        public_assessment(a) for a in assessments.values() if a.stage == "academy"
    ]

    return {
        "curriculum": {
            "id": curriculum.id,
            "domain": curriculum.domain,
            "topic": curriculum.topic,
            "goal": curriculum.goal,
            "prerequisites": list(curriculum.prerequisites),
            "gym_ids": list(curriculum.gym_ids),
            "assessment_ids": list(curriculum.assessment_ids),
            "pass_criteria": curriculum.pass_criteria,
            "created_at": curriculum.created_at.isoformat(),
        },
        "modules": modules_out,
        "assessments": academy_assessments,
        "progress": {
            "completed_modules": [x["id"] for x in modules_out if x["status"] == "completed"],
            "in_progress_modules": [x["id"] for x in modules_out if x["status"] == "in_progress"],
            "mastery": [mp.model_dump(mode="json") for mp in mastery],
        },
    }


def build_gyms_view(
    gyms: list[m.GymDefinition],
    situations: dict[str, m.Situation],
    assessments: dict[str, m.Assessment],
    badges: dict[str, m.BadgeDefinition],
    progress: list[m.GymProgress],
    badge_awards: list[m.BadgeAward],
    championship: m.ChampionshipMemory | None,
    championship_situation: m.Situation | None = None,
    championship_assessment: m.Assessment | None = None,
) -> dict[str, Any]:
    """Adapt saved Gym definitions into the Gym Village payload."""
    progress_by_gym = {p.gym_id: p for p in progress}
    cleared = {p.gym_id for p in progress if p.status == "cleared"}
    awarded_gyms = {b.gym_id for b in badge_awards}

    gyms_out: list[dict[str, Any]] = []
    for gym in sorted(gyms, key=lambda g: g.order):
        sits: list[dict[str, Any]] = []
        for sid in gym.situation_ids:
            sit = situations.get(sid)
            if sit is None:
                continue
            asmt = assessments.get(sit.assessment_id)
            sits.append(
                {
                    "id": sit.id,
                    "gym_id": sit.gym_id,
                    "title": sit.title,
                    "description": sit.description,
                    "scenario": sit.scenario,
                    "task": sit.task,
                    "difficulty": sit.difficulty,
                    "learning_objective_ids": list(sit.learning_objective_ids),
                    "assessment_id": sit.assessment_id,
                    "playground": sit.playground.model_dump(mode="json"),
                    "assessment": public_assessment(asmt) if asmt else None,
                }
            )

        badge = badges.get(gym.badge_id)
        prog = progress_by_gym.get(gym.id)
        unlocked = all(pid in cleared for pid in gym.prerequisite_gym_ids)
        gyms_out.append(
            {
                "id": gym.id,
                "title": gym.title,
                "description": gym.description,
                "order": gym.order,
                "learning_objective_ids": list(gym.learning_objective_ids),
                "situation_ids": list(gym.situation_ids),
                "prerequisite_gym_ids": list(gym.prerequisite_gym_ids),
                "badge_id": gym.badge_id,
                "map_position": gym.map_position,
                "badge": (
                    {
                        "id": badge.id,
                        "name": badge.name,
                        "description": badge.description,
                        "image_id": badge.image_id,
                    }
                    if badge
                    else None
                ),
                "situations": sits,
                "progress": {
                    "status": prog.status
                    if prog
                    else ("unlocked" if unlocked else "locked"),
                    "attempt_count": prog.attempt_count if prog else 0,
                    "badge_awarded": bool(prog.badge_awarded if prog else False)
                    or gym.id in awarded_gyms,
                    "cleared_at": prog.cleared_at.isoformat()
                    if prog and prog.cleared_at
                    else None,
                    "latest_attempt_id": prog.latest_attempt_id if prog else None,
                    "best_scorecard_id": prog.best_scorecard_id if prog else None,
                },
                "unlocked": unlocked,
                "cleared": gym.id in cleared,
            }
        )

    championship_out: dict[str, Any] | None = None
    if championship is not None:
        championship_out = {
            "unlocked": championship.unlocked,
            "completed": championship.completed,
            "completed_at": championship.completed_at.isoformat()
            if championship.completed_at
            else None,
            "challenge_situation_id": championship.challenge_situation_id,
            "assessment_id": championship.assessment_id,
            "comparison_summary": championship.comparison_summary,
            "improvement_areas": list(championship.improvement_areas),
            "situation": (
                {
                    "id": championship_situation.id,
                    "title": championship_situation.title,
                    "description": championship_situation.description,
                    "scenario": championship_situation.scenario,
                    "task": championship_situation.task,
                    "difficulty": championship_situation.difficulty,
                    "assessment_id": championship_situation.assessment_id,
                    "playground": championship_situation.playground.model_dump(mode="json"),
                    "assessment": public_assessment(championship_assessment)
                    if championship_assessment
                    else None,
                }
                if championship_situation
                else None
            ),
        }

    return {
        "gyms": gyms_out,
        "badges": [b.model_dump(mode="json") for b in badge_awards],
        "championship": championship_out,
    }

"""Deterministic validators for assessment items.

These run *before* the LLM Evaluator so exact answers are graded by code, not
by a model. Each validator returns explicit evidence (expected/actual, checks
passed, errors, execution metadata).

No arbitrary model-generated code is executed here. ``run_coding_tests_in_sandbox``
is a placeholder that reports static/demo checks only until a real isolated
sandbox exists.
"""

from __future__ import annotations

import ast
import re
from typing import Any

from app.schemas import memory as m


def _norm(text: str | None) -> str:
    return (text or "").strip().lower()


def validate_multiple_choice(
    item: m.AssessmentItem, answer: m.AnswerRecord
) -> dict[str, Any]:
    """Compare a chosen option against ``evaluation_config['correct_index']``."""
    cfg = item.evaluation_config
    correct = cfg.get("correct_index")
    chosen = answer.structured_response.get("choice_index")
    if chosen is None and answer.text_response is not None:
        # Allow the answer to be the option text itself.
        options = cfg.get("options") or []
        chosen_text = _norm(answer.text_response)
        for idx, opt in enumerate(options):
            if _norm(str(opt)) == chosen_text:
                chosen = idx
                break
    passed = correct is not None and chosen == correct
    return {
        "item_id": item.id,
        "validator": "multiple_choice",
        "expected": correct,
        "actual": chosen,
        "passed": passed,
        "score": item.max_score if passed else 0.0,
        "max_score": item.max_score,
        "errors": [] if correct is not None else ["missing correct_index in evaluation_config"],
    }


def validate_numeric_answer(
    item: m.AssessmentItem, answer: m.AnswerRecord
) -> dict[str, Any]:
    """Compare a numeric answer within ``evaluation_config['tolerance']``."""
    cfg = item.evaluation_config
    expected = cfg.get("expected")
    tolerance = float(cfg.get("tolerance", 0.0))
    raw = answer.text_response
    if raw is None and "value" in answer.structured_response:
        raw = str(answer.structured_response["value"])
    actual: float | None
    try:
        actual = float(str(raw).strip())
    except (TypeError, ValueError):
        actual = None
    if expected is None:
        return {
            "item_id": item.id,
            "validator": "numeric",
            "expected": None,
            "actual": actual,
            "passed": False,
            "score": 0.0,
            "max_score": item.max_score,
            "errors": ["missing expected value in evaluation_config"],
        }
    passed = actual is not None and abs(actual - float(expected)) <= tolerance
    return {
        "item_id": item.id,
        "validator": "numeric",
        "expected": expected,
        "actual": actual,
        "passed": passed,
        "score": item.max_score if passed else 0.0,
        "max_score": item.max_score,
        "errors": [] if actual is not None else ["answer is not numeric"],
    }


def _safe_eval_math(expr: str) -> float | None:
    """Evaluate a simple arithmetic expression safely (no names/calls)."""
    try:
        node = ast.parse(expr, mode="eval")
    except SyntaxError:
        return None

    allowed = (
        ast.Expression,
        ast.BinOp,
        ast.UnaryOp,
        ast.Constant,
        ast.Add,
        ast.Sub,
        ast.Mult,
        ast.Div,
        ast.Pow,
        ast.USub,
        ast.UAdd,
        ast.Mod,
    )

    for n in ast.walk(node):
        if not isinstance(n, allowed):
            return None
    try:
        value = eval(compile(node, "<math>", "eval"), {"__builtins__": {}}, {})
    except Exception:
        return None
    return float(value) if isinstance(value, (int, float)) else None


def validate_math_expression_or_steps(
    item: m.AssessmentItem, answer: m.AnswerRecord
) -> dict[str, Any]:
    """Validate a math expression or a list of solution steps.

    ``evaluation_config`` may contain:
    - ``expected_value``: numeric target (compared with tolerance)
    - ``expected_steps``: list of step strings (normalised comparison)
    """
    cfg = item.evaluation_config
    errors: list[str] = []
    passed = False
    expected: Any = None
    actual: Any = None

    if "expected_value" in cfg:
        expected = cfg["expected_value"]
        tolerance = float(cfg.get("tolerance", 1e-6))
        raw = answer.text_response or str(answer.structured_response.get("value", ""))
        actual = _safe_eval_math(str(raw))
        passed = actual is not None and abs(actual - float(expected)) <= tolerance
        if actual is None:
            errors.append("could not evaluate expression")
    elif "expected_steps" in cfg:
        expected = [_norm(s) for s in cfg["expected_steps"]]
        steps = answer.structured_response.get("steps")
        if steps is None and answer.text_response:
            steps = [s for s in re.split(r"[\n;]+", answer.text_response) if s.strip()]
        actual = [_norm(str(s)) for s in (steps or [])]
        passed = actual == expected
        if not passed:
            errors.append("steps do not match expected sequence")
    else:
        errors.append("no expected_value or expected_steps in evaluation_config")

    return {
        "item_id": item.id,
        "validator": "math",
        "expected": expected,
        "actual": actual,
        "passed": passed,
        "score": item.max_score if passed else 0.0,
        "max_score": item.max_score,
        "errors": errors,
    }


def run_coding_tests_in_sandbox(
    item: m.AssessmentItem, answer: m.AnswerRecord
) -> dict[str, Any]:
    """Placeholder for isolated code execution.

    Until a real sandbox exists, this performs only a static/demo check and
    explicitly reports ``executed: False``. It never runs model-generated code
    in the API process.
    """
    code = answer.text_response or str(answer.structured_response.get("code", ""))
    cfg = item.evaluation_config
    required_tokens = cfg.get("required_tokens") or []
    missing = [tok for tok in required_tokens if tok not in code]
    passed = bool(code.strip()) and not missing
    return {
        "item_id": item.id,
        "validator": "coding_static",
        "executed": False,
        "expected": {"required_tokens": required_tokens},
        "actual": {"length": len(code), "missing_tokens": missing},
        "passed": passed,
        "score": item.max_score if passed else 0.0,
        "max_score": item.max_score,
        "errors": [] if passed else ["static check failed (not real execution)"],
        "note": "Static/demo check only — code was NOT executed.",
    }


def get_speech_transcript(answer: m.AnswerRecord) -> dict[str, Any]:
    """Return the transcript for a speech answer (from text or artifact ref)."""
    transcript = answer.text_response or str(
        answer.structured_response.get("transcript", "")
    )
    return {
        "item_id": answer.assessment_item_id,
        "validator": "speech_transcript",
        "transcript": transcript,
        "artifact_ref": answer.artifact_ref,
        "has_transcript": bool(transcript.strip()),
    }


def validate_item(item: m.AssessmentItem, answer: m.AnswerRecord) -> dict[str, Any]:
    """Dispatch to the right deterministic validator for an item."""
    rt = item.response_type
    if rt == "multiple_choice":
        return validate_multiple_choice(item, answer)
    if rt == "numeric":
        return validate_numeric_answer(item, answer)
    if rt == "code":
        return run_coding_tests_in_sandbox(item, answer)
    if rt == "speech":
        return get_speech_transcript(answer)
    if rt == "structured":
        # Structured answers may still carry a numeric/expression target.
        if "expected_value" in item.evaluation_config or "expected_steps" in item.evaluation_config:
            return validate_math_expression_or_steps(item, answer)
        return {
            "item_id": item.id,
            "validator": "structured",
            "passed": None,
            "score": None,
            "max_score": item.max_score,
            "errors": [],
            "note": "No deterministic check; defer to Evaluator.",
        }
    # text -> no deterministic check
    return {
        "item_id": item.id,
        "validator": "text",
        "passed": None,
        "score": None,
        "max_score": item.max_score,
        "errors": [],
        "note": "Qualitative response; defer to Evaluator.",
    }

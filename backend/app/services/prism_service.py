"""Sarvam Prism service: structured decisions and intent classification.

Prism returns calibrated probabilities for a fixed set of options — no free
text to parse. Used for onboarding intent classification (which domain the
learner wants) and for picking a topic/language option.
"""

from __future__ import annotations

import logging
from typing import Any

from sarvamai import SarvamAI

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class PrismConfigurationError(RuntimeError):
    """Raised when the Sarvam API key is not configured."""


class PrismService:
    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._client: SarvamAI | None = None

    def _require_key(self) -> str:
        if not self._settings.has_sarvam_key:
            raise PrismConfigurationError(
                "SARVAM_API_KEY is not configured. Set it in the environment."
            )
        assert self._settings.sarvam_api_key is not None
        return self._settings.sarvam_api_key.get_secret_value()

    def _get_client(self) -> SarvamAI:
        if self._client is None:
            self._client = SarvamAI(api_subscription_key=self._require_key())
        return self._client

    def classify_domain(self, text: str) -> dict[str, Any]:
        """Classify the learner's free-form goal into a learning domain."""
        client = self._get_client()
        response = client.decisions.create(
            model="sarvam-prism",
            state=text,
            questions={
                "domain": {
                    "type": "choice",
                    "instructions": (
                        "Which learning domain does the learner want? Pick the best fit."
                    ),
                    "criteria": {
                        "language": "learning to speak or understand a spoken language",
                        "mathematics": "learning maths, algebra, graphs or equations",
                        "coding": "learning programming, code or software",
                        "public_speaking": "learning public speaking, presenting or communication",
                    },
                }
            },
        )
        answer = response.answers["domain"]
        return {
            "domain": answer.choice,
            "confidence": answer.confidence,
            "probabilities": answer.probabilities,
        }

    def classify_intent(self, text: str) -> dict[str, Any]:
        """Classify both the learning domain and (for language) the target language."""
        client = self._get_client()
        response = client.decisions.create(
            model="sarvam-prism",
            state=text,
            questions={
                "domain": {
                    "type": "choice",
                    "instructions": (
                        "Which learning domain does the learner want? Pick the best fit."
                    ),
                    "criteria": {
                        "language": "learning to speak or understand a spoken language",
                        "mathematics": "learning maths, algebra, graphs or equations",
                        "coding": "learning programming, code or software",
                        "public_speaking": "learning public speaking, presenting or communication",
                    },
                },
                "language": {
                    "type": "choice",
                    "instructions": (
                        "Which language does the learner want to learn? If they did not "
                        "name a language, pick the most likely one from context."
                    ),
                    "criteria": {
                        "hi-IN": "Hindi",
                        "en-IN": "English",
                        "kn-IN": "Kannada",
                        "ta-IN": "Tamil",
                        "te-IN": "Telugu",
                        "ml-IN": "Malayalam",
                        "mr-IN": "Marathi",
                        "bn-IN": "Bengali",
                        "gu-IN": "Gujarati",
                    },
                },
            },
        )
        domain_answer = response.answers["domain"]
        language_answer = response.answers["language"]
        return {
            "domain": domain_answer.choice,
            "confidence": domain_answer.confidence,
            "probabilities": domain_answer.probabilities,
            "language_code": language_answer.choice,
            "language_confidence": language_answer.confidence,
        }

    def choose_option(
        self, text: str, *, question: str, options: dict[str, str]
    ) -> dict[str, Any]:
        """Pick one option from a set of option-id -> description."""
        client = self._get_client()
        response = client.decisions.create(
            model="sarvam-prism",
            state=text,
            questions={
                "choice": {
                    "type": "choice",
                    "instructions": question,
                    "criteria": options,
                }
            },
        )
        answer = response.answers["choice"]
        return {
            "choice": answer.choice,
            "confidence": answer.confidence,
            "probabilities": answer.probabilities,
        }


def get_prism_service() -> PrismService:
    return PrismService()

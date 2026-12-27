"""Sarvam Translate (Mayura) service: multilingual explanations and translation."""

from __future__ import annotations

import logging
from typing import Any

from sarvamai import SarvamAI

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class TranslateConfigurationError(RuntimeError):
    """Raised when the Sarvam API key is not configured."""


class TranslateService:
    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._client: SarvamAI | None = None

    def _require_key(self) -> str:
        if not self._settings.has_sarvam_key:
            raise TranslateConfigurationError(
                "SARVAM_API_KEY is not configured. Set it in the environment."
            )
        assert self._settings.sarvam_api_key is not None
        return self._settings.sarvam_api_key.get_secret_value()

    def _get_client(self) -> SarvamAI:
        if self._client is None:
            self._client = SarvamAI(api_subscription_key=self._require_key())
        return self._client

    def translate(
        self,
        text: str,
        *,
        source_language_code: str = "en-IN",
        target_language_code: str = "hi-IN",
    ) -> dict[str, Any]:
        """Translate short text between Indian languages."""
        client = self._get_client()
        response = client.text.translate(
            input=text,
            source_language_code=source_language_code,
            target_language_code=target_language_code,
        )
        return {
            "translated_text": response.translated_text,
            "source_language_code": source_language_code,
            "target_language_code": target_language_code,
        }


def get_translate_service() -> TranslateService:
    return TranslateService()

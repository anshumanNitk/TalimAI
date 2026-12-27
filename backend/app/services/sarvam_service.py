"""Sarvam model adapter.

One place constructs and configures ``ChatSarvam`` instances. Agents must not
instantiate raw clients independently. Model IDs, token limits and timeouts come
from backend configuration; the API key is read from the environment only.
"""

from __future__ import annotations

import logging
from typing import Any, TypeVar

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import BaseMessage
from langchain_sarvam import ChatSarvam
from pydantic import BaseModel

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


class SarvamConfigurationError(RuntimeError):
    """Raised when the Sarvam API key is not configured."""


class SarvamService:
    """Builds configured ``ChatSarvam`` instances and validates structured output."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    # -- construction -----------------------------------------------------

    def _require_key(self) -> str:
        if not self._settings.has_sarvam_key:
            raise SarvamConfigurationError(
                "SARVAM_API_KEY is not configured. Set it in the environment."
            )
        assert self._settings.sarvam_api_key is not None
        return self._settings.sarvam_api_key.get_secret_value()

    def build_chat_model(
        self,
        *,
        model: str | None = None,
        max_tokens: int | None = None,
        temperature: float | None = None,
    ) -> ChatSarvam:
        """Create a configured ``ChatSarvam`` instance."""
        return ChatSarvam(
            model=model or self._settings.sarvam_chat_model,
            max_tokens=max_tokens or self._settings.sarvam_chat_max_tokens,
            temperature=(
                temperature
                if temperature is not None
                else self._settings.sarvam_chat_temperature
            ),
            api_key=self._require_key(),
            timeout=self._settings.sarvam_chat_timeout_seconds,
        )

    # -- invocation -------------------------------------------------------

    def invoke(
        self,
        messages: list[BaseMessage] | list[tuple[str, str]],
        *,
        model: str | None = None,
        max_tokens: int | None = None,
        temperature: float | None = None,
    ) -> Any:
        """Invoke the chat model and log safe usage metadata."""
        llm = self.build_chat_model(
            model=model, max_tokens=max_tokens, temperature=temperature
        )
        response = llm.invoke(messages)
        self._log_usage(response)
        return response

    def invoke_structured(
        self,
        messages: list[BaseMessage] | list[tuple[str, str]],
        schema: type[T],
        *,
        model: str | None = None,
        max_tokens: int | None = None,
        temperature: float | None = None,
    ) -> T:
        """Invoke with structured output and re-validate the result.

        The model is asked for ``schema`` via ``with_structured_output``; the
        returned object is validated again before being handed back so callers
        can trust the type.
        """
        llm = self.build_chat_model(
            model=model, max_tokens=max_tokens, temperature=temperature
        )
        structured = llm.with_structured_output(schema)
        result = structured.invoke(messages)
        if isinstance(result, schema):
            return result
        # Some paths may return a dict; validate explicitly.
        return schema.model_validate(result)

    # -- streaming --------------------------------------------------------

    async def stream_text(
        self,
        messages: list[BaseMessage] | list[tuple[str, str]],
        *,
        model: str | None = None,
        max_tokens: int | None = None,
        temperature: float | None = None,
    ):
        """Yield text chunks from the chat model as they arrive.

        Used by the streaming voice path so TTS can start before the full
        response is generated. Falls back to a single chunk if the model does
        not stream.
        """
        llm = self.build_chat_model(
            model=model, max_tokens=max_tokens, temperature=temperature
        )
        async for chunk in llm.astream(messages):
            content = getattr(chunk, "content", None)
            if isinstance(content, str) and content:
                yield content
            elif isinstance(content, list):
                for part in content:
                    if isinstance(part, dict) and part.get("type") == "text":
                        text = part.get("text")
                        if text:
                            yield text
                    elif isinstance(part, str) and part:
                        yield part

    # -- helpers ----------------------------------------------------------

    @staticmethod
    def _log_usage(response: Any) -> None:
        """Log usage metadata without exposing sensitive data."""
        try:
            usage = getattr(response, "usage_metadata", None)
            meta = getattr(response, "response_metadata", {}) or {}
            logger.info(
                "sarvam_chat_ok finish_reason=%s usage=%s",
                meta.get("finish_reason"),
                usage,
            )
        except Exception:  # pragma: no cover - logging must never break a call
            logger.debug("sarvam usage logging failed", exc_info=True)


def get_sarvam_service() -> SarvamService:
    return SarvamService()

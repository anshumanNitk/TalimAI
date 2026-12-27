"""Sarvam voice service: Saaras v4 speech-to-text and Bulbul v4 Flash text-to-speech.

The API key is read from settings (environment) only. Audio artifacts are
written to a local directory and referenced by id — large binary payloads are
never stored in learner memory rows.
"""

from __future__ import annotations

import base64
import logging
import uuid
from pathlib import Path
from typing import Any

from sarvamai import SarvamAI

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class VoiceConfigurationError(RuntimeError):
    """Raised when the Sarvam API key is not configured."""


class VoiceService:
    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._client: SarvamAI | None = None

    def _require_key(self) -> str:
        if not self._settings.has_sarvam_key:
            raise VoiceConfigurationError(
                "SARVAM_API_KEY is not configured. Set it in the environment."
            )
        assert self._settings.sarvam_api_key is not None
        return self._settings.sarvam_api_key.get_secret_value()

    def _get_client(self) -> SarvamAI:
        if self._client is None:
            self._client = SarvamAI(api_subscription_key=self._require_key())
        return self._client

    # -- speech to text ---------------------------------------------------

    def transcribe(
        self,
        audio_bytes: bytes,
        *,
        language_code: str | None = None,
        mode: str | None = None,
        filename: str = "audio.wav",
    ) -> dict[str, Any]:
        """Transcribe audio bytes with Saaras v4."""
        client = self._get_client()
        import io

        response = client.speech_to_text.transcribe(
            file=(filename, io.BytesIO(audio_bytes)),
            model=self._settings.sarvam_stt_model,
            mode=mode or self._settings.sarvam_stt_mode,
            language_code=language_code or self._settings.sarvam_stt_language,
        )
        return {
            "transcript": response.transcript,
            "language_code": response.language_code,
            "request_id": response.request_id,
        }

    # -- dictate (voice onboarding / note-taking) -------------------------

    def dictate(
        self,
        audio_bytes: bytes,
        *,
        language_code: str | None = None,
        filename: str = "audio.wav",
    ) -> dict[str, Any]:
        """Transcribe + clean up a short recording with Sarvam Dictate."""
        client = self._get_client()
        import io

        response = client.dictate.transcribe(
            file=(filename, io.BytesIO(audio_bytes)),
            language_code=language_code or self._settings.sarvam_stt_language,
        )
        return {
            "transcript": response.transcript,
            "text": response.text,
            "language_code": response.language_code,
            "request_id": response.request_id,
        }

    # -- text to speech ---------------------------------------------------

    def resolve_speaker(
        self, language_code: str | None = None, speaker: str | None = None
    ) -> str:
        """Pick the speaker persona for a language (explicit speaker wins)."""
        if speaker:
            return speaker
        lang = language_code or self._settings.sarvam_tts_language
        return self._settings.sarvam_tts_speaker_by_language.get(
            lang, self._settings.sarvam_tts_speaker
        )

    def synthesize(
        self,
        text: str,
        *,
        language_code: str | None = None,
        speaker: str | None = None,
    ) -> dict[str, Any]:
        """Synthesize speech with Bulbul v4 Flash and save a WAV artifact."""
        client = self._get_client()
        lang = language_code or self._settings.sarvam_tts_language
        response = client.text_to_speech.convert(
            text=text,
            language_code=lang,
            speaker=self.resolve_speaker(lang, speaker),
            model=self._settings.sarvam_tts_model,
            output_audio_codec="wav",
            pace=self._settings.sarvam_tts_pace,
            pitch=self._settings.sarvam_tts_pitch,
            loudness=self._settings.sarvam_tts_loudness,
            temperature=self._settings.sarvam_tts_temperature,
        )
        if not response.audios:
            raise RuntimeError("TTS returned no audio.")
        audio_bytes = base64.b64decode(response.audios[0])

        artifact_dir = Path(self._settings.audio_artifact_dir)
        artifact_dir.mkdir(parents=True, exist_ok=True)
        artifact_id = f"{uuid.uuid4()}.wav"
        (artifact_dir / artifact_id).write_bytes(audio_bytes)

        return {
            "audio_ref": f"audio/{artifact_id}",
            "audio_bytes": audio_bytes,
            "request_id": response.request_id,
        }

    def artifact_path(self, audio_ref: str) -> Path | None:
        """Resolve an ``audio/<id>`` reference to a local file path."""
        if not audio_ref.startswith("audio/"):
            return None
        name = audio_ref.split("/", 1)[1]
        # Prevent path traversal.
        if "/" in name or "\\" in name or ".." in name:
            return None
        path = Path(self._settings.audio_artifact_dir) / name
        return path if path.exists() else None


def get_voice_service() -> VoiceService:
    return VoiceService()

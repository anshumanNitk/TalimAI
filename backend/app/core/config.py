"""Application settings loaded from environment variables.

Secrets are read from the environment (or a local .env file) and are never
hardcoded. The Sarvam API key is wrapped in ``SecretStr`` so it cannot be
accidentally printed or serialised.
"""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Talim API"
    environment: str = "development"
    debug: bool = False

    # Read from SARVAM_API_KEY. Never hardcode a value here.
    sarvam_api_key: SecretStr | None = None

    # Sarvam model configuration (kept in config, not scattered in agents).
    sarvam_chat_model: str = "sarvam-105b"
    sarvam_chat_max_tokens: int = 2048
    sarvam_chat_temperature: float | None = None
    sarvam_chat_timeout_seconds: float = 60.0

    # Sarvam voice configuration.
    sarvam_stt_model: str = "saaras:v4"
    sarvam_stt_mode: str = "transcribe"
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_tts_speaker: str = "shubh_en_ads"
    sarvam_tts_language: str = "en-IN"
    sarvam_stt_language: str = "en-IN"

    # Voice delivery: a lively, expressive teacher voice.
    # Bulbul v4 accepts pace 0.5-2.0, pitch -0.5-0.5, loudness 0.1-2.5,
    # temperature 0.01-1.0 (higher = more expressive/emotional).
    # Keep temperature moderate: near 1.0 the model varies its pace/emotion
    # mid-sentence, which sounds like the speech speeding up on its own.
    sarvam_tts_pace: float = 1.32
    sarvam_tts_pitch: float = 0.06
    sarvam_tts_loudness: float = 1.1
    sarvam_tts_temperature: float = 0.5

    # Per-language speaker personas (bulbul:v4-flash persona IDs). Falls back
    # to ``sarvam_tts_speaker`` when a language has no dedicated persona.
    sarvam_tts_speaker_by_language: dict[str, str] = Field(
        default_factory=lambda: {
            "en-IN": "shubh_en_ads",
            "hi-IN": "ishita_hi_edtech",
            "kn-IN": "chaitra_kn_conversation",
            "ta-IN": "gokul_ta_narration",
            "te-IN": "kavitha_te_conversation",
            "ml-IN": "shubh_en_ads",
            "mr-IN": "ishita_mr_conversational",
            "bn-IN": "arnab_bn_conversation",
            "gu-IN": "bhavik_gu_conversation",
            "pa-IN": "anand_pa_conversation",
            "od-IN": "shubh_en_ads",
        }
    )

    # Streaming TTS (Bulbul WebSocket). Audio is streamed as raw PCM
    # (linear16) so the browser can queue chunks without container headers.
    sarvam_tts_stream_codec: str = "linear16"
    sarvam_tts_stream_sample_rate: int = 22050
    sarvam_tts_stream_min_buffer_size: int = 50
    sarvam_tts_stream_max_chunk_length: int = 150
    tts_stream_enabled: bool = True

    # Local directory for generated audio artifacts (git-ignored). On Vercel the
    # project filesystem is read-only, so fall back to the writable /tmp dir.
    audio_artifact_dir: str = Field(
        default_factory=lambda: (
            "/tmp/talim/audio"
            if os.environ.get("VERCEL")
            else str(BACKEND_DIR / "artifacts" / "audio")
        )
    )

    # Authentication. Disabled by default for the POC: every request resolves to
    # a single demo learner. Set AUTH_ENABLED=true to require real sessions.
    auth_enabled: bool = False
    # AUTH_SECRET signs session tokens; set it in production when auth is on.
    auth_secret: SecretStr = Field(
        default_factory=lambda: SecretStr("dev-insecure-secret-change-me")
    )
    auth_token_ttl_seconds: int = 60 * 60 * 24 * 7  # 7 days
    auth_cookie_name: str = "talim_session"
    # On Vercel the frontend and backend are on different domains, so the
    # session cookie must be Secure + SameSite=None to be sent cross-site.
    # Locally (same-site) the defaults stay Secure=False + SameSite=Lax.
    auth_cookie_secure: bool = Field(
        default_factory=lambda: bool(os.environ.get("VERCEL"))
    )
    auth_cookie_samesite: str = Field(
        default_factory=lambda: "none" if os.environ.get("VERCEL") else "lax"
    )

    # PostgreSQL in production (postgresql+asyncpg://...). Falls back to a local
    # SQLite file for development when DATABASE_URL is not set. On Vercel the
    # project filesystem is read-only, so the SQLite fallback uses /tmp.
    database_url: str = Field(
        default_factory=lambda: (
            "sqlite+aiosqlite:////tmp/talim.db"
            if os.environ.get("VERCEL")
            else f"sqlite+aiosqlite:///{(BACKEND_DIR / 'talim.db').as_posix()}"
        )
    )

    # Origins allowed to call this API. Local dev origins are always allowed;
    # the deployed production frontend is allowed too. Override/extend with the
    # FRONTEND_ORIGINS env var (comma-separated list).
    frontend_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "https://talim-ai-murex.vercel.app",
        ]
    )

    @field_validator("frontend_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        """Accept a comma-separated FRONTEND_ORIGINS env var as well as a list."""
        if isinstance(value, str):
            return [o.strip() for o in value.split(",") if o.strip()]
        return value

    @property
    def has_sarvam_key(self) -> bool:
        """True when a non-empty Sarvam API key is configured."""
        return bool(self.sarvam_api_key and self.sarvam_api_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()

"""Application settings loaded from environment variables.

Secrets are read from the environment (or a local .env file) and are never
hardcoded. The Sarvam API key is wrapped in ``SecretStr`` so it cannot be
accidentally printed or serialised.
"""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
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

    # Local directory for generated audio artifacts (git-ignored).
    audio_artifact_dir: str = Field(
        default_factory=lambda: str(BACKEND_DIR / "artifacts" / "audio")
    )

    # PostgreSQL in production (postgresql+asyncpg://...). Falls back to a local
    # SQLite file for development when DATABASE_URL is not set.
    database_url: str = Field(
        default_factory=lambda: f"sqlite+aiosqlite:///{(BACKEND_DIR / 'talim.db').as_posix()}"
    )

    # Local Next.js dev origins allowed to call this API.
    frontend_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
    )

    @property
    def has_sarvam_key(self) -> bool:
        """True when a non-empty Sarvam API key is configured."""
        return bool(self.sarvam_api_key and self.sarvam_api_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()

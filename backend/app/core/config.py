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

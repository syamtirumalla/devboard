import json
import os
from pathlib import Path
from typing import Annotated

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def _load_example_secret() -> str | None:
    example_path = Path(__file__).resolve().parent / ".env.example"
    if not example_path.is_file():
        return None
    for line in example_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped.startswith("SECRET_KEY="):
            return stripped.split("=", 1)[1].strip()
    return None


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    DATABASE_URL: str = "sqlite:///./devboard.db"
    CORS_ORIGINS: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://localhost:5174",
    ]
    RATE_LIMIT_LOGIN: str = "10/minute"
    RATE_LIMIT_REGISTER: str = "5/minute"
    RATE_LIMIT_DEMO: str = "5/minute"
    DEMO_MODE: bool = False
    SEED_ON_START: bool = False

    @field_validator("SECRET_KEY")
    @classmethod
    def secret_key_must_be_strong(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("SECRET_KEY must not be empty")
        if len(cleaned) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters")
        if "change-me" in cleaned.lower():
            raise ValueError("SECRET_KEY must not contain placeholder 'change-me'")
        example_secret = _load_example_secret()
        if example_secret and cleaned == example_secret:
            raise ValueError("SECRET_KEY must not match the .env.example placeholder")
        return cleaned

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
                if not isinstance(parsed, list):
                    raise ValueError("CORS_ORIGINS JSON value must be a list")
                return [str(origin).strip() for origin in parsed if str(origin).strip()]
            return [origin.strip() for origin in raw.split(",") if origin.strip()]
        return v

    @model_validator(mode="after")
    def forbid_sqlite_on_render(self) -> "Settings":
        render_env = os.getenv("RENDER", "").strip().lower()
        is_render = render_env not in ("", "0", "false", "no", "off")
        if is_render and self.DATABASE_URL.strip().lower().startswith("sqlite"):
            raise ValueError(
                "DATABASE_URL cannot use SQLite when running on Render "
                "(RENDER env var is set); configure PostgreSQL instead."
            )
        return self


settings = Settings()

"""Application settings, read from environment variables (or a local .env file)."""

import secrets
from functools import lru_cache
from typing import Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "HostelSplit API"
    environment: str = "development"

    # SQLite for local development; set DATABASE_URL to a PostgreSQL URL in production.
    database_url: str = "sqlite:///./hostelsplit.db"

    # Optional. Balances are kept here for a while so they are not added up on every visit.
    redis_url: str | None = None

    # Comma-separated list of allowed frontend origins for CORS.
    cors_origins: str = "http://localhost:5173"

    # Signs login tokens. If JWT_SECRET is not set, a random one is made at startup, so there is
    # never a guessable default (the only cost: restarting the server logs everyone out).
    jwt_secret: str = Field(default_factory=lambda: secrets.token_hex(32), min_length=32)
    access_token_expire_minutes: int = Field(default=60 * 24, gt=0)

    # The header in which the hosting service writes a visitor's real internet address. Leave it
    # empty when there is no proxy in front: anybody could then send this header themselves.
    client_address_header: str | None = None

    # Optional. With a key, people can scan a bill instead of typing it in. SecretStr shows up as
    # ********** when printed, so the key can't end up in a log by accident.
    gemini_api_key: SecretStr | None = None
    # Asked in this order, the fastest first. Google retires models; then change this, not the code.
    gemini_models: str = "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.1-flash-lite"

    # bcrypt work factor: each +1 doubles the time needed to hash (and to guess) a password.
    bcrypt_rounds: int = Field(default=12, ge=4, le=16)

    @field_validator("database_url")
    @classmethod
    def _name_the_postgres_driver(cls, url: str) -> str:
        # Supabase and Render hand out "postgresql://..." or "postgres://...". SQLAlchemy reads the
        # first as "use the old psycopg2 driver" and refuses the second. We install psycopg 3.
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url

    @field_validator("redis_url")
    @classmethod
    def _check_redis_url(cls, url: str | None) -> str | None:
        if not url:
            return None  # REDIS_URL= with nothing after it means "no Redis"
        if not url.startswith(("redis://", "rediss://")):
            # Upstash shows an https:// address too, but that is for a different kind of client.
            raise ValueError("REDIS_URL must start with redis:// or rediss://")
        # Upstash only accepts encrypted connections (rediss, with a second s) and hangs up on all
        # others. Its example command contains redis:// though, so that is easily copied.
        if url.startswith("redis://") and (urlsplit(url).hostname or "").endswith(".upstash.io"):
            return "rediss://" + url.removeprefix("redis://")
        return url

    @field_validator("gemini_api_key", mode="before")
    @classmethod
    def _empty_key_means_no_key(cls, key: object) -> object:
        if isinstance(key, str):
            return key.strip() or None  # a pasted key often brings a space or a line break along
        return key

    @model_validator(mode="after")
    def _require_jwt_secret_in_production(self) -> Self:
        if self.environment == "production" and "jwt_secret" not in self.model_fields_set:
            raise ValueError("JWT_SECRET must be set when ENVIRONMENT=production")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

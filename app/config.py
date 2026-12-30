import os
from pathlib import Path
import warnings

_DEV_FALLBACK_SECRET = "dev-only-insecure-secret-key-change-me-in-prod"
_DEFAULT_DEV_ORIGINS = ["http://127.0.0.1:8000", "http://localhost:8000"]


def _parse_origins(raw: str | None, app_env: str) -> list[str]:
    if not raw:
        return [] if app_env.lower() == "production" else list(_DEFAULT_DEV_ORIGINS)
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _load_jwt_secret(app_env: str) -> str:
    secret = os.getenv("JWT_SECRET_KEY") or os.getenv("JWT_SECRET")
    is_prod = app_env.lower() == "production"

    if not secret:
        if is_prod:
            raise RuntimeError(
                "JWT_SECRET_KEY (at least 32 characters) must be set when APP_ENV=production."
            )
        warnings.warn(
            "JWT_SECRET_KEY is not set; using a development-only fallback secret. "
            "Set JWT_SECRET_KEY in your environment for production.",
            stacklevel=2,
        )
        return _DEV_FALLBACK_SECRET

    if len(secret.encode("utf-8")) < 32:
        if is_prod:
            raise RuntimeError("JWT_SECRET_KEY must be at least 32 bytes in production.")
        warnings.warn(
            "JWT_SECRET_KEY is shorter than 32 bytes; use a longer secret for HS256 security.",
            stacklevel=2,
        )

    return secret


class Settings:
    def __init__(self) -> None:
        self.app_env: str = os.getenv("APP_ENV", "development")
        self.jwt_secret: str = _load_jwt_secret(self.app_env)
        self.access_token_expire_minutes: int = int(
            os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")
        )
        self.db_path: str = os.getenv("SPLITUP_DB_PATH") or os.getenv("DB_PATH") or "splitup.db"
        self.cors_origins: list[str] = _parse_origins(os.getenv("CORS_ORIGINS"), self.app_env)


settings = Settings()
BASE_DIR = Path(__file__).resolve().parent.parent

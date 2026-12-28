import os
from pathlib import Path


def _parse_origins(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


class Settings:
    app_env: str = os.getenv("APP_ENV", "development")
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-only-secret-change-in-prod")
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
    db_path: str = os.getenv("DB_PATH", "splitup.db")
    cors_origins: list[str] = _parse_origins(os.getenv("CORS_ORIGINS"))


settings = Settings()
BASE_DIR = Path(__file__).resolve().parent.parent

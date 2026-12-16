from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App settings loaded from .env with safe local development defaults."""

    # Default to a local SQLite file so onboarding requires zero DB setup;
    # changing DATABASE_URL to a Postgres URI switches databases in Week 4.
    DATABASE_URL: str = "sqlite:///./splitwise.db"
    SECRET_KEY: str = "dev-secret-change-before-deploy-key1"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

"""All settings in one place, read from environment variables / .env file.

Analogy: this is the switchboard. Every other file asks this one
"which database?", "which AI?" instead of hard-coding answers.
"""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    llm_provider: str = "demo"  # demo | anthropic | openai
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-5-5"
    openai_api_key: str = ""
    openai_model: str = "gpt-4.1-mini"

    database_url: str = "sqlite:///./storage/invoices.db"
    storage_dir: str = "./storage/files"
    frontend_origin: str = "http://localhost:3000"

    # Worker
    worker_poll_seconds: float = 1.0
    max_attempts: int = 3

    # Email intake
    email_enabled: bool = False
    imap_host: str = "imap.gmail.com"
    imap_user: str = ""
    imap_password: str = ""
    imap_folder: str = "INBOX"
    email_poll_seconds: int = 120

    # Daily summary
    summary_enabled: bool = False
    summary_hour: int = 20
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    summary_to: str = ""

    @property
    def storage_path(self) -> Path:
        p = Path(self.storage_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache
def get_settings() -> Settings:
    return Settings()

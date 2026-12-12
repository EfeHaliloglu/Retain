"""Uygulama ayarları. Değerler ortam değişkenlerinden ve (varsa) `infra/.env` dosyasından okunur.

Ortam değişkeni her zaman dosyadaki değeri ezer; testler bu yolla sahte sağlayıcıları seçer.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

_HERE = Path(__file__).resolve()
# Repoda: retain/services/api/app/config.py → retain/. Docker imajında: /app/app/config.py
# (üst klasör az); orada REPO_ROOT kullanılmaz, ayarlar ortam değişkenlerinden gelir.
REPO_ROOT = _HERE.parents[3] if len(_HERE.parents) > 3 else _HERE.parents[1]
SERVER_VERSION = "0.1.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / "infra" / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Genel
    app_env: Literal["development", "production", "test"] = "development"
    log_level: str = "INFO"
    public_base_url: str = "http://localhost:8000"

    # Veritabanı ve depolama
    database_url: str = "postgresql+psycopg://retain:retain@localhost:5432/retain"
    storage_dir: Path = REPO_ROOT / "services" / "api" / ".data" / "storage"
    audio_retention_days: int = 7

    # Dil modeli (ADR-003)
    llm_provider: Literal["gemini", "anthropic", "fake"] = "gemini"
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    llm_model_smart: str = "gemini-4-hydrogen"
    llm_model_fast: str = "gemini-4-hydrogen"
    llm_model_vision: str = "gemini-4-hydrogen"
    llm_long_context_tokens: int = 150_000

    # Yazıya dökme (ADR-002)
    stt_provider: Literal["groq", "gemini", "fake"] = "groq"
    groq_api_key: str = ""
    groq_stt_model: str = "whisper-large-v3"

    # Ses araçları. `passthrough` yalnızca testler içindir: dosyalar dönüştürülmeden geçer.
    audio_backend: Literal["ffmpeg", "passthrough"] = "ffmpeg"

    # Sınırlar ve maliyet
    max_session_minutes: int = 240
    monthly_budget_usd: float = 10.0  # 0: sınır yok
    pricing_file: Path = _HERE.parents[1] / "pricing.toml"
    worker_concurrency: int = 2
    worker_poll_seconds: float = 1.0
    job_lock_timeout_minutes: int = 10
    max_segment_mb: int = 50
    max_import_mb: int = 500
    max_image_mb: int = 15
    max_note_chars: int = 10_000


@lru_cache
def get_settings() -> Settings:
    return Settings()

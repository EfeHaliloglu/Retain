"""Sağlayıcı seçimi. Gerçek adaptörler (`stt_groq`, `stt_gemini`, `llm_gemini`, `llm_anthropic`)
Faz 2'de eklenir; o zamana kadar yalnızca `fake` çalışır."""

from __future__ import annotations

from functools import lru_cache

from app.ai.providers.base import LLMProvider, STTProvider
from app.config import get_settings


@lru_cache
def get_stt() -> STTProvider:
    name = get_settings().stt_provider
    if name == "fake":
        from app.ai.providers.fake import FakeSTT

        return FakeSTT()
    raise NotImplementedError(f"STT_PROVIDER={name} henüz yazılmadı (Faz 2.3)")


@lru_cache
def get_llm() -> LLMProvider:
    name = get_settings().llm_provider
    if name == "fake":
        from app.ai.providers.fake import FakeLLM

        return FakeLLM()
    raise NotImplementedError(f"LLM_PROVIDER={name} henüz yazılmadı (Faz 2.6)")

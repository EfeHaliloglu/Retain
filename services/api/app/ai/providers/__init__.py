"""Sağlayıcı seçimi (README §5.1). `LLM_PROVIDER` ve `STT_PROVIDER` ile seçilir; Groq yazıya
dökme başarısız olursa ve Gemini anahtarı varsa Gemini Transcribe yedek olarak denenir (ADR-002)."""

from __future__ import annotations

import logging
from functools import lru_cache
from pathlib import Path

from app.ai.providers.base import LLMProvider, RetryLater, STTProvider, SttResult
from app.ai.providers.http import ProviderRejected
from app.config import get_settings

log = logging.getLogger("retain.providers")


class FallbackSTT:
    """Önce birincil sağlayıcı; geçici hata veya kota durumunda ikincil. İkisi de başarısızsa
    birincilin hatası yükselir (kuyruk ona göre bekler veya tekrar dener)."""

    def __init__(self, primary: STTProvider, secondary: STTProvider) -> None:
        self.primary, self.secondary = primary, secondary
        self.name = primary.name

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        try:
            return self.primary.transcribe(path, lang=lang, vocabulary=[])
        except ProviderRejected:
            raise  # istek hatalı: yedek de düzeltmez
        except (RetryLater, ConnectionError, TimeoutError, OSError) as first:
            log.warning("%s başarısız (%s); %s deneniyor", self.primary.name, first, self.secondary.name)
            try:
                return self.secondary.transcribe(path, lang=lang, vocabulary=vocabulary)
            except Exception as second:
                log.warning("yedek de başarısız: %s", second)
                raise first from second


@lru_cache
def get_stt() -> STTProvider:
    s = get_settings()
    if s.stt_provider == "fake":
        from app.ai.providers.fake import FakeSTT

        return FakeSTT()
    if s.stt_provider == "gemini":
        from app.ai.providers.gemini import GeminiSTT

        return GeminiSTT(s.gemini_api_key)
    from app.ai.providers.stt_groq import GroqSTT

    groq = GroqSTT(s.groq_api_key, s.groq_stt_model)
    if s.gemini_api_key:
        from app.ai.providers.gemini import GeminiSTT

        return FallbackSTT(groq, GeminiSTT(s.gemini_api_key))
    return groq


@lru_cache
def get_llm() -> LLMProvider:
    s = get_settings()
    if s.llm_provider == "fake":
        from app.ai.providers.fake import FakeLLM

        return FakeLLM()
    if s.llm_provider == "gemini":
        from app.ai.providers.gemini import GeminiLLM

        return GeminiLLM(s.gemini_api_key)
    from app.ai.providers.anthropic import AnthropicLLM

    return AnthropicLLM(s.anthropic_api_key)

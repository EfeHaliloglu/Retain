"""Sağlayıcı arayüzleri. Hat aşamaları yalnızca bu arayüzleri görür; hangi sağlayıcının
kullanılacağı `LLM_PROVIDER` ve `STT_PROVIDER` ile seçilir (README §5.1)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol, TypeVar

from pydantic import BaseModel

M = TypeVar("M", bound=BaseModel)


class RetryLater(Exception):
    """Sağlayıcı şimdilik hizmet veremiyor (429 kota, 503 yoğunluk). İş kaybolmaz; kuyruk
    `retry_after` saniye sonra tekrar dener ve bu deneme hak sayısından düşülmez."""

    def __init__(self, retry_after: float, reason: str = "rate_limited"):
        super().__init__(f"{reason}: {retry_after:.0f} s sonra tekrar")
        self.retry_after = retry_after
        self.reason = reason


@dataclass
class Usage:
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0  # `input_tokens`'a dahil değil; fiyatı farklı (Claude: 1,25×)
    audio_seconds: float = 0.0


@dataclass
class SttSegment:
    start_ms: int
    end_ms: int
    text: str
    avg_logprob: float | None = None


@dataclass
class SttResult:
    segments: list[SttSegment]
    usage: Usage
    language: str | None = None


@dataclass
class LlmResult[T: BaseModel]:
    output: T
    usage: Usage
    raw: str = field(default="", repr=False)


class STTProvider(Protocol):
    name: str

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult: ...


class LLMProvider(Protocol):
    name: str

    def generate(self, *, system: str, blocks: list[str], schema: type[M], model: str) -> LlmResult[M]: ...

    def vision(self, *, images: list[Path], prompt: str, schema: type[M], model: str) -> LlmResult[M]: ...

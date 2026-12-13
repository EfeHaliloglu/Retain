"""Gemini sağlayıcıları (README §5.1, ADR-002, ADR-003): Interactions API, `google-genai` SDK.

- `GeminiLLM`: yapılandırılmış çıktı `response_format` içinde JSON şemasıyla; yanıt aynı
  Pydantic modeliyle yeniden doğrulanır. İstekler `store=False` (ücretsiz katmanda da saklanmaz).
- `GeminiSTT`: `gemini-transcribe-1` (`v1beta`), kelime zaman damgaları ve `custom_vocabulary`.
"""

from __future__ import annotations

import base64
import contextlib
import json
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.ai.providers.base import LlmResult, M, SttResult, SttSegment, Usage
from app.ai.providers.http import translate
from app.ai.schemas import strict_schema

SENTENCE_END = (".", "?", "!", "…")
MAX_SEGMENT_S = 12.0
REQUEST_TIMEOUT_MS = 300_000  # düşünen model uzun transkriptte 1-2 dk sürebilir


def _client(api_key: str, *, beta: bool = False) -> Any:
    from google import genai

    if not api_key:
        raise ValueError("GEMINI_API_KEY boş")
    # Zaman aşımı şart: aksi halde takılan bir istek worker iş parçacığını süresiz bekletir.
    from google.genai import types

    # SDK'nın kendi yeniden denemesi kapalı: 429/503'te iş parçacığını dakikalarca tutuyor ve
    # gövdedeki bekleme süresini (günlük kota: saatler) bilmiyor. Tekrarı kuyruk yapar (http.py).
    options = types.HttpOptions(
        timeout=REQUEST_TIMEOUT_MS,
        api_version="v1beta" if beta else None,
        retry_options=types.HttpRetryOptions(attempts=1),
    )
    return genai.Client(api_key=api_key, http_options=options)


def _usage(interaction: Any, model: str) -> Usage:
    u = getattr(interaction, "usage", None)
    cached = int(getattr(u, "total_cached_tokens", 0) or 0)
    return Usage(
        "gemini",
        model,
        # Gemini önbellekten okunanları girdi sayısına dahil eder; maliyette ayrı fiyatlanır.
        input_tokens=max(0, int(getattr(u, "total_input_tokens", 0) or 0) - cached),
        output_tokens=int(getattr(u, "total_output_tokens", 0) or 0)
        + int(getattr(u, "total_thought_tokens", 0) or 0),
        cache_read_tokens=cached,
    )


class InvalidModelOutput(Exception):
    """Model şemaya uymayan çıktı verdi. Tekrar denemek çoğu zaman düzeltir."""


class GeminiLLM:
    name = "gemini"

    def __init__(self, api_key: str) -> None:
        self._client = _client(api_key)

    def _create(self, model: str, schema: type[M], **kw: Any) -> LlmResult[M]:
        try:
            interaction = self._client.interactions.create(
                model=model,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": strict_schema(schema),
                },
                store=False,
                **kw,
            )
        except Exception as e:
            raise translate(e) from e
        raw = interaction.output_text or ""
        try:
            output = schema.model_validate_json(raw)
        except ValidationError as e:
            raise InvalidModelOutput(f"{schema.__name__}: {e.error_count()} hata; {raw[:200]!r}") from e
        return LlmResult(output=output, usage=_usage(interaction, model), raw=raw)

    def generate(self, *, system: str, blocks: list[str], schema: type[M], model: str) -> LlmResult[M]:
        # Transkript bloğu her zaman ilk sırada: aynı önekle gelen istekler önbellekten okunabilir.
        return self._create(
            model, schema, system_instruction=system, input=[{"type": "text", "text": b} for b in blocks]
        )

    def vision(self, *, images: list[Path], prompt: str, schema: type[M], model: str) -> LlmResult[M]:
        parts: list[dict[str, Any]] = [
            {"type": "image", "mime_type": "image/jpeg", "data": base64.b64encode(p.read_bytes()).decode()}
            for p in images
        ]
        parts.append({"type": "text", "text": prompt})
        return self._create(model, schema, input=parts)


def _seconds(v: Any) -> float:
    if v is None:
        return 0.0
    if isinstance(v, int | float):
        return float(v)
    s = str(v)
    return float(s[:-1]) if s.endswith("s") else float(s)


def words_to_segments(words: list[tuple[float, float, str]]) -> list[SttSegment]:
    """Kelime zaman damgalarını cümle benzeri segmentlere toplar (Whisper segmentleriyle aynı ölçek)."""
    segs: list[SttSegment] = []
    cur: list[tuple[float, float, str]] = []

    def flush() -> None:
        if cur:
            text = " ".join(w[2].strip() for w in cur if w[2].strip())
            if text:
                segs.append(SttSegment(round(cur[0][0] * 1000), round(cur[-1][1] * 1000), text))
            cur.clear()

    for w in words:
        cur.append(w)
        if w[2].rstrip().endswith(SENTENCE_END) or cur[-1][1] - cur[0][0] > MAX_SEGMENT_S:
            flush()
    flush()
    return segs


class GeminiSTT:
    name = "gemini"
    model = "gemini-transcribe-1"

    def __init__(self, api_key: str) -> None:
        self._client = _client(api_key, beta=True)

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        config: dict[str, Any] = {"mode": {"type": "verbatim", "timestamp_granularities": ["word"]}}
        if lang:
            config["language_codes"] = [lang if "-" in lang else f"{lang}-{lang.upper()}"]
        if vocabulary:
            config["custom_vocabulary"] = vocabulary[:1000]
        uploaded = None
        try:
            uploaded = self._client.files.upload(file=str(path))
            interaction = self._client.interactions.create(
                model=self.model,
                input=[
                    {"type": "audio", "uri": uploaded.uri, "mime_type": uploaded.mime_type or "audio/flac"}
                ],
                generation_config={"transcription_config": config},
                store=False,
            )
        except Exception as e:
            raise translate(e) from e
        finally:
            if uploaded is not None:
                # Temizlik başarısızsa dosya 48 saatte kendiliğinden silinir.
                with contextlib.suppress(Exception):
                    self._client.files.delete(name=uploaded.name)

        words: list[tuple[float, float, str]] = []
        for step in getattr(interaction, "steps", None) or []:
            for content in getattr(step, "content", None) or []:
                for ann in getattr(content, "annotations", None) or []:
                    if getattr(ann, "type", None) == "word_info":
                        words.append((_seconds(ann.start_offset), _seconds(ann.end_offset), str(ann.text)))
        segs = words_to_segments(words)
        if not segs and (interaction.output_text or "").strip():
            segs = [SttSegment(0, 0, interaction.output_text.strip())]
        usage = _usage(interaction, self.model)
        usage.audio_seconds = segs[-1].end_ms / 1000 if segs else 0.0
        return SttResult(segments=segs, usage=usage, language=lang)


def dump_schema(schema: type[M]) -> str:  # hata ayıklama için
    return json.dumps(strict_schema(schema), ensure_ascii=False, indent=2)

"""Groq Whisper (README §5.1, ADR-002): OpenAI uyumlu uç nokta, `verbose_json` segment zaman damgaları.

`prompt` parametresi bilerek gönderilmez: Faz 0'da terim ipucunun dökümün içine sızdığı ve
konuşmanın ~%22'sini kaybettirdiği ölçüldü.
"""

from __future__ import annotations

from pathlib import Path

import httpx

from app.ai.providers.base import SttResult, SttSegment, Usage
from app.ai.providers.http import check

BASE_URL = "https://api.groq.com/openai/v1"
MIN_BILLED_SECONDS = 10  # Groq her isteği en az 10 saniye ücretlendirir
MIME = {
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
}


class GroqSTT:
    name = "groq"

    def __init__(self, api_key: str, model: str, *, timeout: float = 300, base_url: str = BASE_URL) -> None:
        if not api_key:
            raise ValueError("GROQ_API_KEY boş")
        self.model = model
        self._client = httpx.Client(
            base_url=base_url, headers={"Authorization": f"Bearer {api_key}"}, timeout=timeout
        )

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        # Ders sözlüğü (S9) bilerek kullanılmaz: ne `prompt`'a ne başka bir alana (ADR-002).
        del vocabulary
        data: dict[str, str | list[str]] = {
            "model": self.model,
            "response_format": "verbose_json",
            "timestamp_granularities[]": "segment",
            "temperature": "0",
        }
        if lang:
            data["language"] = lang
        with path.open("rb") as f:
            resp = self._client.post(
                "/audio/transcriptions",
                data=data,
                files={"file": (path.name, f, MIME.get(path.suffix.lower(), "application/octet-stream"))},
            )
        check(resp.status_code, resp.headers, resp.text)
        body = resp.json()
        segs = [
            SttSegment(
                start_ms=round(float(s["start"]) * 1000),
                end_ms=round(float(s["end"]) * 1000),
                text=str(s.get("text", "")).strip(),
                avg_logprob=s.get("avg_logprob"),
            )
            for s in body.get("segments") or []
            if str(s.get("text", "")).strip()
        ]
        seconds = float(body.get("duration") or (segs[-1].end_ms / 1000 if segs else 0))
        return SttResult(
            segments=segs,
            usage=Usage("groq", self.model, audio_seconds=max(seconds, MIN_BILLED_SECONDS)),
            language=_lang_code(body.get("language")),
        )


_NAMES = {"turkish": "tr", "english": "en", "german": "de", "french": "fr", "spanish": "es", "arabic": "ar"}


def _lang_code(lang: object) -> str | None:
    if not isinstance(lang, str) or not lang:
        return None
    lang = lang.lower()
    return lang if len(lang) == 2 else _NAMES.get(lang)

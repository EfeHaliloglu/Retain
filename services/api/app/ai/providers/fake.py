"""Sahte sağlayıcılar: ağa çıkmadan `tests/fixtures/` altındaki kayıtlı yanıtları döndürür.

Fixture'lardaki `source_ids` değerleri `"@0"`, `"@1"` gibi yer tutuculardır; sahte model bunları
istemde gerçekten geçen kimliklere (`s000`, `b01`, `n02`...) sırayla eşler. Böylece aynı fixture
ses, fotoğraf ve yalnızca not oturumlarında geçerli atıflar üretir ve `verify` aşaması gerçekçi
biçimde sınanır.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from app.ai.providers.base import LlmResult, M, SttResult, SttSegment, Usage
from app.ai.schemas import AskOutput, VerifyOutput

FIXTURES = Path(__file__).resolve().parents[3] / "tests" / "fixtures"
SOURCE_ID = re.compile(r"\[([sbn]\d{2,4})\b")
ITEM_ID = re.compile(r'<oge id="([^"]+)"')
ASK_LINE = re.compile(r"^\[((?:\d+:)?[sbn]\d+)[^\]]*\]\s?(.*)$", re.M)
WORD = re.compile(r"\w{4,}")


def fake_ask(text: str) -> dict[str, Any]:
    """Derse sor için gerçekçi sahte cevap: soruyla en az bir uzun kelime paylaşan ilk kaynak
    satırına atıf yapar (bir de uydurma atıf ekler; sunucu onu silmeli). Yoksa "geçmiyor" der."""
    m = re.search(r"<soru>(.*?)</soru>", text, re.S)
    words = {w.casefold() for w in WORD.findall(m.group(1) if m else "")}
    for sid, line in ASK_LINE.findall(text):
        if words & {w.casefold() for w in WORD.findall(line)}:
            return {"answer_md": f"Kayıtta şöyle geçiyor: {line.strip()} [{sid}][s999].", "found": True}
    return {"answer_md": "Bu kayıtlarda geçmiyor.", "found": False}


class FakeSTT:
    name = "fake"

    def __init__(self, fixture: str = "default") -> None:
        self.fixture = fixture
        self.calls: list[Path] = []

    def transcribe(self, path: Path, *, lang: str | None, vocabulary: list[str]) -> SttResult:
        self.calls.append(path)
        data = json.loads((FIXTURES / "stt" / f"{self.fixture}.json").read_text(encoding="utf-8"))
        segs = [SttSegment(**s) for s in data["segments"]]
        seconds = (segs[-1].end_ms / 1000) if segs else 0.0
        return SttResult(segments=segs, usage=Usage("fake", "fake-stt", audio_seconds=seconds), language="tr")


def _substitute(node: Any, ids: list[str]) -> Any:
    if isinstance(node, dict):
        return {k: _substitute(v, ids) for k, v in node.items()}
    if isinstance(node, list):
        return [_substitute(v, ids) for v in node]
    if isinstance(node, str) and node.startswith("@") and node[1:].isdigit():
        return ids[int(node[1:]) % len(ids)] if ids else "s000"
    return node


class FakeLLM:
    name = "fake"

    def __init__(self, overrides: dict[str, Any] | None = None) -> None:
        # Testler belirli bir şema için farklı yanıt verdirmek isterse buraya koyar.
        self.overrides = overrides or {}
        self.calls: list[tuple[str, str]] = []
        # (şema, system, bloklar): testler prompt'a giden bağlamı (dil ayarı, ders sözlüğü) denetler.
        self.prompts: list[tuple[str, str, list[str]]] = []

    def _load(self, schema: type[BaseModel]) -> Any:
        if schema.__name__ in self.overrides:
            return self.overrides[schema.__name__]
        return json.loads((FIXTURES / "llm" / f"{schema.__name__}.json").read_text(encoding="utf-8"))

    def generate(self, *, system: str, blocks: list[str], schema: type[M], model: str) -> LlmResult[M]:
        self.calls.append((schema.__name__, model))
        self.prompts.append((schema.__name__, system, list(blocks)))
        text = "\n".join(blocks)
        if schema is AskOutput and schema.__name__ not in self.overrides:
            data: Any = fake_ask(text)
        elif schema is VerifyOutput and schema.__name__ not in self.overrides:
            data = {
                "verdicts": [
                    {"item_id": i, "verdict": "supported", "note": None} for i in ITEM_ID.findall(text)
                ]
            }
        else:
            ids = list(dict.fromkeys(SOURCE_ID.findall(text)))
            data = _substitute(self._load(schema), ids)
        raw = json.dumps(data, ensure_ascii=False)
        usage = Usage("fake", model, input_tokens=len(text) // 4, output_tokens=len(raw) // 4)
        return LlmResult(output=schema.model_validate(data), usage=usage, raw=raw)

    def vision(self, *, images: list[Path], prompt: str, schema: type[M], model: str) -> LlmResult[M]:
        self.calls.append((schema.__name__, model))
        data = self._load(schema)
        return LlmResult(output=schema.model_validate(data), usage=Usage("fake", model, input_tokens=1000))

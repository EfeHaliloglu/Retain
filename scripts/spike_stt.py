# /// script
# requires-python = ">=3.12"
# dependencies = ["google-genai>=3.8", "openai", "pydantic>=2", "python-dotenv"]
# ///
"""Faz 0 keşfi: yazıya dökme ve kart üretimi (Milestones 0.13–0.14).

Örnek kaydı üç yazıya dökme modeliyle karşılaştırır, sonra en iyi dökümden
README §5.2 biçiminde transkript bloğu kurup Gemini ile yapılandırılmış çıktı
olarak kart ve test üretir. Atıfların gerçek segmentlere gittiğini denetler.

Çalıştırma (repo kökünden):
    uv run scripts/spike_stt.py [ses_dosyası]

Anahtarlar infra/.env'den okunur. Tam çıktılar samples/out/ altına yazılır
(git'e girmez; içerik kaydın telif sahibine aittir). Özet rapor ekrana basılır.
"""

from __future__ import annotations

import json
import os
import random
import sys
import time
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from google import genai
from openai import OpenAI
from pydantic import BaseModel, ConfigDict, Field

ROOT = Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")
load_dotenv(ROOT / "infra" / ".env")

_args = [a for a in sys.argv[1:] if not a.startswith("--")]
AUDIO = Path(_args[0]) if _args else ROOT / "samples" / "fizik1_ders1_sample_4dk.m4a"
OUT = ROOT / "samples" / "out"
OUT.mkdir(parents=True, exist_ok=True)

# Fizik dersine özgü terimler: Gemini Transcribe'ın custom_vocabulary özelliğini dener
# (README S9 "ders sözlüğü"nün karşılığı).
VOCAB = ["boyut analizi", "birim", "kütle", "uzunluk", "SI", "dimensiyon", "skaler", "vektör"]

GROQ_PRICE_PER_HOUR = {"whisper-large-v3": 0.111, "whisper-large-v3-turbo": 0.04}


# --------------------------------------------------------------------------- yazıya dökme


class Seg(BaseModel):
    start: float
    end: float
    text: str
    avg_logprob: float | None = None


def groq_transcribe(model: str, use_prompt: bool) -> tuple[list[Seg], float]:
    client = OpenAI(api_key=os.environ["GROQ_API_KEY"], base_url="https://api.groq.com/openai/v1")
    t0 = time.perf_counter()
    with AUDIO.open("rb") as f:
        resp = client.audio.transcriptions.create(
            file=(AUDIO.name, f.read()),
            model=model,
            language="tr",
            response_format="verbose_json",
            timestamp_granularities=["segment"],
            # Dikkat: Whisper, ipucu metnini sessiz/yazı tahtası anlarında dökümün içine "sızdırabilir"
            # (Faz 0'da gözlendi). Bu yüzden ipuçlu ve ipuçsuz sonuç ayrı ayrı ölçülür.
            **({"prompt": "Temel Fizik 1 dersi: " + ", ".join(VOCAB)} if use_prompt else {}),
        )
    elapsed = time.perf_counter() - t0
    data = resp.model_dump() if hasattr(resp, "model_dump") else dict(resp)
    segs = [
        Seg(start=s["start"], end=s["end"], text=s["text"].strip(), avg_logprob=s.get("avg_logprob"))
        for s in data.get("segments") or []
    ]
    return segs, elapsed


def _seconds(v: Any) -> float:
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v)
    return float(s[:-1]) if s.endswith("s") else float(s)


def gemini_transcribe() -> tuple[list[Seg], float]:
    client = genai.Client(http_options={"api_version": "v1beta"})
    t0 = time.perf_counter()
    uploaded = client.files.upload(file=str(AUDIO))
    interaction = client.interactions.create(
        model="gemini-transcribe-1",
        input=[{"type": "audio", "uri": uploaded.uri, "mime_type": uploaded.mime_type or "audio/m4a"}],
        generation_config={
            "transcription_config": {
                "language_codes": ["tr-TR"],
                "custom_vocabulary": VOCAB,
                "mode": {"type": "verbatim", "timestamp_granularities": ["word"]},
            }
        },
        store=False,
    )
    elapsed = time.perf_counter() - t0
    try:
        client.files.delete(name=uploaded.name)
    except Exception:  # noqa: BLE001 - temizlik başarısızsa dosya 48 saatte kendiliğinden silinir
        pass

    # Kelime zaman damgalarını ~cümle segmentlerine topla (Whisper segmentleriyle kıyaslanabilsin).
    words: list[tuple[float, float, str]] = []
    for step in getattr(interaction, "steps", None) or []:
        for content in getattr(step, "content", None) or []:
            for ann in getattr(content, "annotations", None) or []:
                if getattr(ann, "type", None) == "word_info":
                    words.append((_seconds(ann.start_offset), _seconds(ann.end_offset), ann.text))
    segs: list[Seg] = []
    cur: list[tuple[float, float, str]] = []
    for w in words:
        cur.append(w)
        if w[2].rstrip().endswith((".", "?", "!")) or (cur[-1][1] - cur[0][0]) > 12:
            segs.append(Seg(start=cur[0][0], end=cur[-1][1], text=" ".join(x[2] for x in cur).strip()))
            cur = []
    if cur:
        segs.append(Seg(start=cur[0][0], end=cur[-1][1], text=" ".join(x[2] for x in cur).strip()))
    if not segs and interaction.output_text:
        segs = [Seg(start=0, end=0, text=interaction.output_text.strip())]
    return segs, elapsed


# --------------------------------------------------------------------------- transkript bloğu (README §5.2)


def fmt_ts(sec: float) -> str:
    s = int(sec)
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def transcript_block(segs: list[Seg], title: str) -> tuple[str, set[str]]:
    width = 3 if len(segs) <= 999 else 4
    ids: set[str] = set()
    lines = []
    for i, s in enumerate(segs):
        sid = f"s{i:0{width}d}"
        ids.add(sid)
        low = " [?]" if s.avg_logprob is not None and s.avg_logprob < -1.0 else ""
        lines.append(f"[{sid} {fmt_ts(s.start)[3:]}] {s.text}{low}")
    head = f"<ders>{title}, mod: ders</ders>\n<isaretler>\n</isaretler>\n<tahta>\n</tahta>\n<notlar>\n</notlar>"
    return f"{head}\n<dokum>\n" + "\n".join(lines) + "\n</dokum>", ids


# --------------------------------------------------------------------------- çıktı şemaları (README §5.3)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Card(Strict):
    concept_term: str | None
    type: Literal["basic", "cloze", "reverse"]
    front: str
    back: str
    extra: str | None
    bloom: Literal["remember", "understand", "apply"]
    source_ids: list[str] = Field(min_length=1)
    covers_bookmark: str | None


class CardsOutput(Strict):
    cards: list[Card]


class QuizItem(Strict):
    type: Literal["mcq", "true_false", "cloze"]
    prompt: str
    options: list[str] | None
    correct_index: int | None
    answer_text: str | None
    explanation: str
    source_ids: list[str]


class QuizOutput(Strict):
    items: list[QuizItem]


def strict_schema(model: type[BaseModel]) -> dict[str, Any]:
    """Pydantic şemasını sağlayıcıya uygun hale getirir: `anyOf[X, null]` → `type: [X, "null"]`,
    her nesnede `additionalProperties: false`, desteklenmeyen kısıtlar atılır."""

    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            if "$ref" in node:
                return walk(defs[node["$ref"].split("/")[-1]])
            if "anyOf" in node:
                variants = [walk(v) for v in node["anyOf"]]
                non_null = [v for v in variants if v.get("type") != "null"]
                if len(non_null) == 1 and len(variants) == 2:
                    merged = dict(non_null[0])
                    t = merged.get("type")
                    merged["type"] = [t, "null"] if isinstance(t, str) else t
                    return merged
                return {"anyOf": variants}
            out = {k: walk(v) for k, v in node.items() if k not in ("title", "default", "minLength", "maxLength")}
            if out.get("type") == "object":
                out["additionalProperties"] = False
                out["required"] = list(out.get("properties", {}).keys())
            return out
        if isinstance(node, list):
            return [walk(v) for v in node]
        return node

    return walk(schema)


CARD_RULES = """Sen bir üniversite dersinin kaydından çalışma kartı hazırlayan titiz bir asistansın.
Kurallar:
1. Atomik: bir kart, tek bir bilgi.
2. Ön yüz tek ve net cevabı olan bir soru. "X nedir?" dışında "neden", "nasıl", "farkı ne", "hangi durumda" ve uygulama soruları da karışık gelsin.
3. Arka yüz kısa (genelde 25 kelimeden az); uzun açıklama `extra` alanına.
4. Soru cevabı ele vermesin.
5. Cloze kartta boşluk anahtar terimdir, {{c1::...}} biçiminde, kart başına bir boşluk.
6. Listeler tek karta sığdırılmaz.
7. Mümkünse hocanın kendi örneği kullanılır.
8. Her kartta en az bir `source_ids` (ör. "s012") bulunur; yalnızca transkriptte geçen kimlikleri kullan.
9. Kaynakta olmayan bilgi ekleme. [?] işaretli segmentlere dayanarak kesin kart üretme.
10. Bloom dağılımı: en az %50 remember, en az %30 understand, en az %10 apply.
Bütün metinler Türkçe."""

QUIZ_RULES = """Ders kaydından mini test hazırla.
- Yaklaşık %60 çoktan seçmeli (mcq), %20 doğru/yanlış (true_false), %20 boşluk doldurma (cloze).
- mcq: tam 4 seçenek, tek doğru; çeldiriciler aynı konudan ve tipik yanılgılardan; "Hepsi"/"Hiçbiri" yasak.
- true_false: options ["Doğru", "Yanlış"], correct_index 0 veya 1.
- cloze: options null, correct_index null, answer_text dolu.
- explanation: doğru cevabın neden doğru olduğu ve en çekici yanlışın neden yanlış olduğu.
- source_ids: yalnızca transkriptte geçen kimlikler.
Bütün metinler Türkçe."""


def gemini_generate(model: str, system: str, block: str, task: str, out_model: type[BaseModel]):
    client = genai.Client()
    t0 = time.perf_counter()
    interaction = client.interactions.create(
        model=model,
        system_instruction=system,
        input=[{"type": "text", "text": block}, {"type": "text", "text": task}],
        response_format={"type": "text", "mime_type": "application/json", "schema": strict_schema(out_model)},
        store=False,
    )
    elapsed = time.perf_counter() - t0
    parsed = out_model.model_validate_json(interaction.output_text)
    usage = getattr(interaction, "usage", None)
    return parsed, elapsed, usage


def shuffle_mcq(items: list[QuizItem], rng: random.Random) -> None:
    """README §5.5: konum yanlılığına karşı seçenekleri üretimden sonra karıştır."""
    for it in items:
        if it.type == "mcq" and it.options and it.correct_index is not None:
            correct = it.options[it.correct_index]
            opts = list(it.options)
            rng.shuffle(opts)
            it.options = opts
            it.correct_index = opts.index(correct)


# --------------------------------------------------------------------------- ana akış


def main() -> None:
    for key in ("GROQ_API_KEY", "GEMINI_API_KEY"):
        if not os.environ.get(key):
            sys.exit(f"{key} infra/.env içinde yok.")
    audio_min = None
    print(f"ses: {AUDIO.name} ({AUDIO.stat().st_size / 1e6:.1f} MB)\n")

    results: dict[str, tuple[list[Seg], float]] = {}
    skip_gemini = "--skip-gemini" in sys.argv
    only_stt = "--only-stt" in sys.argv
    runs = [
        ("groq/whisper-large-v3+ipucu", lambda: groq_transcribe("whisper-large-v3", True)),
        ("groq/whisper-large-v3", lambda: groq_transcribe("whisper-large-v3", False)),
        ("groq/whisper-large-v3-turbo", lambda: groq_transcribe("whisper-large-v3-turbo", False)),
    ]
    if not skip_gemini:
        runs.append(("gemini/gemini-transcribe-1", gemini_transcribe))
    for name, fn in runs:
        try:
            segs, elapsed = fn()
            results[name] = (segs, elapsed)
            audio_min = audio_min or (segs[-1].end / 60 if segs else None)
            low = sum(1 for s in segs if s.avg_logprob is not None and s.avg_logprob < -1.0)
            words = sum(len(s.text.split()) for s in segs)
            print(f"[{name}] {len(segs)} segment, {words} kelime, {elapsed:.1f} s, düşük güvenli segment: {low}")
            (OUT / f"transcript_{name.split('/')[1].replace('+', '_')}.txt").write_text(
                "\n".join(f"[{fmt_ts(s.start)}] {s.text}" for s in segs), encoding="utf-8"
            )
        except Exception as e:  # noqa: BLE001 - keşif scripti: bir sağlayıcının hatası diğerlerini durdurmasın
            print(f"[{name}] HATA: {type(e).__name__}: {e}")

    if audio_min:
        for m, price in GROQ_PRICE_PER_HOUR.items():
            print(f"  maliyet tahmini {m}: saatte {price} $ → bu kayıt {price * audio_min / 60:.4f} $")

    if only_stt:
        return
    base_name = "groq/whisper-large-v3" if "groq/whisper-large-v3" in results else next(iter(results), None)
    if not base_name:
        sys.exit("Hiçbir yazıya dökme sonucu yok.")
    segs = results[base_name][0]
    block, ids = transcript_block(segs, "Temel Fizik 1, Ders 1: Boyut Analizi (4 dk kesit)")
    (OUT / "transcript_block.txt").write_text(block, encoding="utf-8")
    print(f"\nkart ve test için döküm: {base_name} ({len(ids)} segment)")

    model = os.environ.get("LLM_MODEL_SMART", "gemini-4-hydrogen")
    rng = random.Random(42)
    report: dict[str, Any] = {"audio": AUDIO.name, "transcript_from": base_name, "llm": model}

    cards, t_cards, u_cards = gemini_generate(
        model, CARD_RULES, block, "Bu kayıttan tam 8 kart üret.", CardsOutput
    )
    bad = [c for c in cards.cards if not set(c.source_ids) <= ids]
    bloom = {b: sum(1 for c in cards.cards if c.bloom == b) for b in ("remember", "understand", "apply")}
    print(f"[kartlar] {len(cards.cards)} kart, {t_cards:.1f} s, geçersiz atıf: {len(bad)}, bloom: {bloom}")
    report["cards"] = cards.model_dump()

    quiz, t_quiz, u_quiz = gemini_generate(model, QUIZ_RULES, block, "Bu kayıttan tam 4 soru üret.", QuizOutput)
    shuffle_mcq(quiz.items, rng)
    bad_q = [q for q in quiz.items if not set(q.source_ids) <= ids]
    mcq_ok = all(len(q.options or []) == 4 for q in quiz.items if q.type == "mcq")
    print(f"[test] {len(quiz.items)} soru, {t_quiz:.1f} s, geçersiz atıf: {len(bad_q)}, mcq 4 seçenek: {mcq_ok}")
    report["quiz"] = quiz.model_dump()
    report["usage"] = {"cards": str(u_cards), "quiz": str(u_quiz)}

    (OUT / "cards_quiz_gemini.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\nÖrnek kartlar:")
    for c in cards.cards[:4]:
        print(f"  ({c.type}/{c.bloom}) {c.front}\n      → {c.back}   {c.source_ids}")
    print(f"\nTam çıktılar: {OUT}")


if __name__ == "__main__":
    main()

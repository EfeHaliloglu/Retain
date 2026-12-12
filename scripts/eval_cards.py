"""Kart ve test kalite raporu (Milestones 2.12, README §5.4–5.6).

Bir veya daha çok oturum paketini (`GET /v1/sessions/{id}` yanıtı) ölçer:
- kaynağa bağlılık: `verify` oranı (supported / bütün öğeler) ve atıfların geçerliliği
- tekrar oranı: kartlar arasında `rapidfuzz.token_set_ratio > 90` olan çiftler
- kart uzunluğu: arka yüz kelime sayısı (kural: genelde < 25), ön yüz kelime sayısı
- Bloom dağılımı (hedef: hatırlama >= %50, anlama >= %30, uygulama >= %10)
- işaret karşılama: her işaret (±60 s) en az bir kartla karşılanmış mı
- önemli not karşılama: önem bildiren her not (anahtar kelime sezgisi) en az bir kartta kaynak mı
- çoktan seçmeli doğru cevap konumu dağılımı

Kullanım (repo kökünden):
    uv run --project services/api python scripts/eval_cards.py paket1.json [paket2.json ...]
    RETAIN_URL=http://localhost:8000 RETAIN_TOKEN=... \\
        uv run --project services/api python scripts/eval_cards.py --session <oturum-id> ...
    --strict: kabul kriterleri sağlanmazsa çıkış kodu 1.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from rapidfuzz import fuzz

DUP_THRESHOLD = 90
BACK_WORD_LIMIT = 25
BOOKMARK_WINDOW_MS = 60_000
IMPORTANT_NOTE = re.compile(
    r"önemli|sınav|çıkar|dikkat|unutma|mutlaka|kesin|!|important|exam", re.IGNORECASE
)
_CLOZE = re.compile(r"\{\{c\d+::(.*?)(?:::[^}]*)?\}\}")
_NON_WORD = re.compile(r"[^\w]+")


def normalize(text: str) -> str:
    return _NON_WORD.sub(" ", _CLOZE.sub(r"\1", text or "").casefold()).strip()


def words(text: str | None) -> int:
    return len((text or "").split())


def clock_ms(value: str | None) -> int | None:
    if not value:
        return None
    parts = value.strip().split(":")
    try:
        nums = [float(p) for p in parts]
    except ValueError:
        return None
    sec = 0.0
    for n in nums:
        sec = sec * 60 + n
    return round(sec * 1000)


def valid_ids(pkg: dict[str, Any]) -> set[str]:
    n_seg = len(pkg.get("transcript") or [])
    width = 3 if n_seg <= 1000 else 4
    ids = {f"s{i:0{width}d}" for i in range(n_seg)}
    ids |= {f"b{i:02d}" for i in range(1, len(pkg.get("board_notes") or []) + 1)}
    ids |= {f"n{i:02d}" for i in range(1, len(pkg.get("notes") or []) + 1)}
    return ids


def evaluate(pkg: dict[str, Any]) -> dict[str, Any]:
    session = pkg.get("session") or {}
    cards = [c for c in pkg.get("cards") or [] if c.get("status") != "deleted"]
    quiz = [q for q in pkg.get("quiz_items") or [] if q.get("status") != "deleted"]
    items = cards + quiz
    ids = valid_ids(pkg)

    verify = (session.get("stats") or {}).get("verify") or {}
    cited_ok = sum(1 for i in items if i.get("source_ids") and set(i["source_ids"]) <= ids)

    texts = [normalize(f"{c.get('front')} {c.get('back')}") for c in cards]
    dup_pairs = sum(
        1
        for a in range(len(texts))
        for b in range(a + 1, len(texts))
        if fuzz.token_set_ratio(texts[a], texts[b]) > DUP_THRESHOLD
    )
    dup_cards = len({b for a in range(len(texts)) for b in range(a + 1, len(texts))
                     if fuzz.token_set_ratio(texts[a], texts[b]) > DUP_THRESHOLD})

    backs = [words(c.get("back")) for c in cards]
    fronts = [words(c.get("front")) for c in cards]
    bloom = Counter(c.get("bloom") or "?" for c in cards)

    # İşaretler: kartın `covers_bookmark` saati veya kaynak segmentinin başlangıcı ±60 s içinde.
    seg_start = {}
    transcript = pkg.get("transcript") or []
    width = 3 if len(transcript) <= 1000 else 4
    for i, t in enumerate(transcript):
        seg_start[f"s{i:0{width}d}"] = t.get("start_ms", 0)
    card_times: list[int] = []
    for c in cards:
        if (ms := clock_ms(c.get("covers_bookmark"))) is not None:
            card_times.append(ms)
        card_times += [seg_start[s] for s in c.get("source_ids") or [] if s in seg_start]
    bookmarks = [b.get("at_ms", 0) for b in pkg.get("bookmarks") or []]
    covered_marks = sum(1 for b in bookmarks if any(abs(b - t) <= BOOKMARK_WINDOW_MS for t in card_times))

    notes = pkg.get("notes") or []
    important = [f"n{i:02d}" for i, n in enumerate(notes, 1) if IMPORTANT_NOTE.search(n.get("text") or "")]
    cited = {s for c in cards for s in c.get("source_ids") or []}
    covered_notes = sum(1 for n in important if n in cited)

    positions = Counter(
        q.get("correct_index") for q in quiz if q.get("type") == "mcq" and q.get("correct_index") is not None
    )

    def ratio(a: int, b: int) -> float | None:
        return round(a / b, 3) if b else None

    return {
        "session_id": session.get("id"),
        "title": (pkg.get("summary") or {}).get("title") or session.get("title"),
        "duration_min": round((session.get("duration_ms") or 0) / 60000, 1),
        "providers": (session.get("stats") or {}).get("providers"),
        "cards": len(cards),
        "quiz_items": len(quiz),
        "needs_review": sum(1 for i in items if i.get("status") == "needs_review"),
        "grounded_ratio": verify.get("grounded_ratio"),
        "valid_citation_ratio": ratio(cited_ok, len(items)),
        "duplicate_pairs": dup_pairs,
        "duplicate_ratio": ratio(dup_cards, len(cards)),
        "back_words_median": statistics.median(backs) if backs else None,
        "back_over_limit_ratio": ratio(sum(1 for b in backs if b >= BACK_WORD_LIMIT), len(backs)),
        "front_words_median": statistics.median(fronts) if fronts else None,
        "bloom": {k: ratio(v, len(cards)) for k, v in sorted(bloom.items())},
        "bookmark_coverage": ratio(covered_marks, len(bookmarks)),
        "important_note_coverage": ratio(covered_notes, len(important)),
        "mcq_correct_positions": dict(sorted(positions.items())),
    }


def check(r: dict[str, Any]) -> list[str]:
    """Milestones Faz 2 kabul kriterleri; ihlal listesi."""
    issues = []
    if r["grounded_ratio"] is not None and r["grounded_ratio"] < 0.95:
        issues.append(f"kaynağa bağlılık {r['grounded_ratio']:.1%} < %95")
    if r["valid_citation_ratio"] is not None and r["valid_citation_ratio"] < 1:
        issues.append("geçersiz atıf var")
    if r["duplicate_pairs"]:
        issues.append(f"{r['duplicate_pairs']} tekrar çifti")
    if r["bookmark_coverage"] is not None and r["bookmark_coverage"] < 1:
        issues.append(f"işaret karşılama {r['bookmark_coverage']:.0%}")
    if r["important_note_coverage"] is not None and r["important_note_coverage"] < 1:
        issues.append(f"önemli not karşılama {r['important_note_coverage']:.0%}")
    b = r["bloom"]
    if r["cards"] >= 8 and (b.get("remember", 0) or 0) < 0.5:
        issues.append("Bloom: hatırlama < %50")
    if r["cards"] >= 8 and (b.get("understand", 0) or 0) < 0.3:
        issues.append("Bloom: anlama < %30")
    return issues


def fetch(session_id: str) -> dict[str, Any]:
    import httpx

    base = os.environ.get("RETAIN_URL", "http://localhost:8000")
    token = os.environ["RETAIN_TOKEN"]
    r = httpx.get(f"{base}/v1/sessions/{session_id}", headers={"Authorization": f"Bearer {token}"}, timeout=60)
    r.raise_for_status()
    return r.json()


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("packages", nargs="*", type=Path, help="oturum paketi JSON dosyaları")
    p.add_argument("--session", action="append", default=[], help="API'den alınacak oturum kimliği")
    p.add_argument("--json", action="store_true", help="raporu JSON olarak yaz")
    p.add_argument("--strict", action="store_true", help="kriter ihlalinde çıkış kodu 1")
    args = p.parse_args()

    pkgs = [json.loads(f.read_text(encoding="utf-8")) for f in args.packages]
    pkgs += [fetch(s) for s in args.session]
    if not pkgs:
        p.error("en az bir paket veya --session gerekli")
    reports = [evaluate(pkg) for pkg in pkgs]
    failed = False
    if args.json:
        print(json.dumps(reports, ensure_ascii=False, indent=1))
    for r in reports:
        issues = check(r)
        failed |= bool(issues)
        if args.json:
            continue
        print(f"\n## {r['title']}  ({r['duration_min']} dk, {r['providers']})")
        for key in (
            "cards", "quiz_items", "needs_review", "grounded_ratio", "valid_citation_ratio",
            "duplicate_pairs", "duplicate_ratio", "back_words_median", "back_over_limit_ratio",
            "front_words_median", "bloom", "bookmark_coverage", "important_note_coverage",
            "mcq_correct_positions",
        ):
            print(f"- {key}: {r[key]}")
        print("- kriterler:", "geçti" if not issues else "; ".join(issues))
    return 1 if (failed and args.strict) else 0


if __name__ == "__main__":
    raise SystemExit(main())

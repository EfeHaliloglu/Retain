"""`verify` ve `finalize` aşamaları (README §5.6).

Doğrulama iki katmanlı:
1. Kesin kontrol: atıf yapılan kimlik girdide gerçekten var mı? Olmayan kimlik silinir;
   hiç geçerli kaynağı kalmayan öğe `deleted` olur.
2. Hızlı model: her öğe yalnızca kendi kaynak metniyle karşılaştırılır. `unsupported` silinir,
   `partial` `needs_review` olur.
3. Tekrar ayıklama: normalize metinde `rapidfuzz.token_set_ratio > 90` olan öğelerden yalnızca
   iyisi kalır (önce `supported`, sonra üretim sırası). Kartlar aynı dersin diğer oturumlarındaki
   kartlarla da karşılaştırılır; orada zaten olan kart yeniden eklenmez.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime

from rapidfuzz import fuzz
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import storage
from app.ai.prompts import load_prompt
from app.ai.schemas import VerifyOutput
from app.models import AudioSegment, Card, Job, QuizItem, StudySession
from app.worker.stages.common import StageContext, get_session, load_block, record_usage

CONTEXT_SEGMENTS = 2  # atıf yapılan her segmentin önünden ve arkasından bağlam satırı


def _line_id(line: str) -> str | None:
    if not line.startswith("["):
        return None
    end = min((i for i in (line.find(" "), line.find("]")) if i > 0), default=-1)
    return line[1:end] if end > 1 else None


def _source_text(block_text: str, ids: list[str]) -> str:
    """Atıf yapılan satırlar `>>` ile; transkript satırlarının çevresi (±2 segment) bağlam olarak.
    Konuşma dilinde özne çoğu zaman bir iki cümle önce geçer ("O bir silindirdir"); bağlam
    olmadan doğrulayıcı doğru öğeleri `partial` sayıyor."""
    wanted = set(ids)
    lines = block_text.splitlines()
    seg_lines = [(i, lid) for i, line in enumerate(lines) if (lid := _line_id(line)) and lid.startswith("s")]
    pos = {lid: k for k, (_, lid) in enumerate(seg_lines)}
    show: set[int] = set()
    for i, line in enumerate(lines):
        if _line_id(line) in wanted:
            show.add(i)
    for sid in wanted & pos.keys():
        k = pos[sid]
        for j in range(max(0, k - CONTEXT_SEGMENTS), min(len(seg_lines), k + CONTEXT_SEGMENTS + 1)):
            show.add(seg_lines[j][0])
    return "\n".join((">> " if _line_id(lines[i]) in wanted else "   ") + lines[i] for i in sorted(show))


DUPLICATE_THRESHOLD = 90
_CLOZE = re.compile(r"\{\{c\d+::(.*?)(?:::[^}]*)?\}\}")
_NON_WORD = re.compile(r"[^\w]+")


def normalize(text: str) -> str:
    return _NON_WORD.sub(" ", _CLOZE.sub(r"\1", text).casefold()).strip()


def _card_text(c: Card) -> str:
    return normalize(f"{c.front} {c.back}")


def _quiz_text(q: QuizItem) -> str:
    return normalize(f"{q.prompt} {_quiz_answer(q)}")


def _dedupe(rows: list[Card] | list[QuizItem], existing: list[str]) -> int:
    """Kalan öğeler arasında tekrarları siler; silinen sayısını döndürür. `rows` üretim sırasında."""
    kept = list(existing)
    removed = 0
    alive = [r for r in rows if r.status != "deleted"]
    for row in sorted(alive, key=lambda r: r.status != "active"):  # kararlı: önce supported
        text = _card_text(row) if isinstance(row, Card) else _quiz_text(row)
        if any(fuzz.token_set_ratio(text, k) > DUPLICATE_THRESHOLD for k in kept):
            row.status = "deleted"
            removed += 1
        else:
            kept.append(text)
    return removed


def _course_card_texts(db: Session, s: StudySession) -> list[str]:
    if s.course_id is None:
        return []
    rows = db.scalars(
        select(Card)
        .join(StudySession, StudySession.id == Card.session_id)
        .where(
            StudySession.course_id == s.course_id,
            Card.session_id != s.id,
            Card.status.in_(("active", "needs_review")),
        )
    )
    return [_card_text(c) for c in rows]


def verify(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    block = load_block(db, s)
    valid = block.ids

    items: dict[str, Card | QuizItem] = {}
    cards = list(
        db.scalars(
            select(Card)
            .where(Card.session_id == s.id, Card.origin == "ai", Card.status == "active")
            .order_by(Card.created_at, Card.id)
        )
    )
    quiz = list(
        db.scalars(
            select(QuizItem)
            .where(QuizItem.session_id == s.id, QuizItem.status == "active")
            .order_by(QuizItem.created_at, QuizItem.id)
        )
    )
    dropped = 0
    for prefix, rows in (("c", cards), ("q", quiz)):
        for n, row in enumerate(rows):
            kept = [i for i in row.source_ids if i in valid]
            if kept != list(row.source_ids):
                row.source_ids = kept
            if not kept:
                row.status = "deleted"
                dropped += 1
                continue
            items[f"{prefix}{n}"] = row

    verdicts: dict[str, str] = {}
    if items:
        parts = []
        for key, row in items.items():
            body = (
                f"Ön: {row.front}\nArka: {row.back}"
                if isinstance(row, Card)
                else f"Soru: {row.prompt}\nCevap: {_quiz_answer(row)}"
            )
            parts.append(
                f'<oge id="{key}">\n{body}\nKaynak:\n{_source_text(block.text, list(row.source_ids))}\n</oge>'
            )
        res = ctx.llm.generate(
            system=load_prompt("verify.v2"),
            blocks=["\n".join(parts)],
            schema=VerifyOutput,
            model=ctx.settings.llm_model_fast,
        )
        verdicts = {v.item_id: v.verdict for v in res.output.verdicts}
        record_usage(db, s.id, job, res.usage)

    for key, row in items.items():
        v = verdicts.get(key, "partial")  # karar gelmeyen öğe kontrol edilmeli
        if v == "unsupported":
            row.status = "deleted"
            dropped += 1
        elif v == "partial":
            row.status = "needs_review"
    total = len(items) + dropped
    supported = sum(1 for r in items.values() if r.status == "active")
    needs_review = sum(1 for r in items.values() if r.status == "needs_review")
    # Tekrar oranı kaynağa bağlılığı etkilemez: oran tekrarlar ayıklanmadan hesaplanır.
    grounded = round(supported / total, 3) if total else None
    duplicates = _dedupe(cards, _course_card_texts(db, s)) + _dedupe(quiz, [])
    s.stats = {
        **(s.stats or {}),
        "verify": {
            "items": total,
            "supported": supported,
            "needs_review": needs_review,
            "dropped": dropped,
            "duplicates": duplicates,
            "grounded_ratio": grounded,
        },
    }
    db.commit()


def _quiz_answer(q: QuizItem) -> str:
    if q.options and q.correct_index is not None and 0 <= q.correct_index < len(q.options):
        return q.options[q.correct_index]
    return q.answer_text or ""


def finalize(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    partial = bool(job.payload.get("partial"))
    counts = {
        "cards": len(
            db.scalars(select(Card.id).where(Card.session_id == s.id, Card.status != "deleted")).all()
        ),
        "quiz_items": len(
            db.scalars(
                select(QuizItem.id).where(QuizItem.session_id == s.id, QuizItem.status != "deleted")
            ).all()
        ),
    }
    s.stats = {
        **(s.stats or {}),
        "counts": counts,
        "providers": {"stt": ctx.stt.name, "llm": ctx.llm.name},
        "finished_at": datetime.now(UTC).isoformat(),
    }
    s.status = "partial" if partial else "ready"
    s.error = None if not partial else s.error
    if ctx.settings.audio_retention_days == 0:
        for seg in db.scalars(select(AudioSegment).where(AudioSegment.session_id == s.id)):
            for rel in {seg.path, seg.normalized_path} - {None}:
                storage.abs_path(rel).unlink(missing_ok=True)  # type: ignore[arg-type]
    db.commit()

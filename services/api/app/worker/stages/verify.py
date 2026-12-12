"""`verify` ve `finalize` aşamaları (README §5.6).

Doğrulama iki katmanlı:
1. Kesin kontrol: atıf yapılan kimlik girdide gerçekten var mı? Olmayan kimlik silinir;
   hiç geçerli kaynağı kalmayan öğe `deleted` olur.
2. Hızlı model: her öğe yalnızca kendi kaynak metniyle karşılaştırılır. `unsupported` silinir,
   `partial` `needs_review` olur.
Tekrar ayıklama (`rapidfuzz`) Faz 2.8'de eklenir.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import storage
from app.ai.prompts import load_prompt
from app.ai.schemas import VerifyOutput
from app.models import AudioSegment, Card, Job, QuizItem
from app.worker.stages.common import StageContext, get_session, load_block, record_usage


def _source_text(block_text: str, ids: list[str]) -> str:
    wanted = tuple(f"[{i} " for i in ids) + tuple(f"[{i}]" for i in ids)
    return "\n".join(line for line in block_text.splitlines() if line.startswith(wanted))


def verify(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    block = load_block(db, s)
    valid = block.ids

    items: dict[str, Card | QuizItem] = {}
    cards = db.scalars(
        select(Card).where(Card.session_id == s.id, Card.origin == "ai", Card.status == "active")
    )
    quiz = db.scalars(select(QuizItem).where(QuizItem.session_id == s.id, QuizItem.status == "active"))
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
            system=load_prompt("verify.v1"),
            blocks=["\n".join(parts)],
            schema=VerifyOutput,
            model=ctx.settings.llm_model_fast,
        )
        verdicts = {v.item_id: v.verdict for v in res.output.verdicts}
        record_usage(db, s.id, job, res.usage)

    supported = 0
    for key, row in items.items():
        v = verdicts.get(key, "partial")  # karar gelmeyen öğe kontrol edilmeli
        if v == "unsupported":
            row.status = "deleted"
            dropped += 1
        elif v == "partial":
            row.status = "needs_review"
        else:
            supported += 1
    total = len(items) + dropped
    s.stats = {
        **(s.stats or {}),
        "verify": {
            "items": total,
            "supported": supported,
            "needs_review": len(items) - supported,
            "dropped": dropped,
            "grounded_ratio": round(supported / total, 3) if total else None,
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

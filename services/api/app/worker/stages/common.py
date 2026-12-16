"""Aşamaların ortak yardımcıları: bağlam, transkript bloğunu veritabanından kurma, kullanım kaydı."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import pricing
from app.ai.providers.base import LLMProvider, STTProvider, Usage
from app.ai.transcript_format import BoardIn, NoteIn, SegIn, TranscriptBlock, build
from app.config import Settings, get_settings
from app.models import (
    BoardImage,
    BoardNote,
    Bookmark,
    Concept,
    Course,
    Job,
    Note,
    StudySession,
    Tombstone,
    TranscriptSeg,
    UsageEvent,
)


@dataclass
class StageContext:
    settings: Settings
    stt: STTProvider
    llm: LLMProvider
    worker_id: str = "worker"
    extra: dict[str, object] = field(default_factory=dict)


class StageError(Exception):
    """Aşama tekrar denense de düzelmeyecek bir durumla karşılaştı (ör. dosya yok)."""


def get_session(db: Session, job: Job) -> StudySession:
    if job.session_id is None:
        raise StageError("iş bir oturuma bağlı değil")
    s = db.get(StudySession, job.session_id)
    if s is None:
        raise StageError(f"oturum yok: {job.session_id}")
    return s


def load_block(db: Session, s: StudySession) -> TranscriptBlock:
    course = db.get(Course, s.course_id) if s.course_id else None
    segs = db.scalars(
        select(TranscriptSeg).where(TranscriptSeg.session_id == s.id).order_by(TranscriptSeg.start_ms)
    ).all()
    boards = db.execute(
        select(BoardNote, BoardImage.at_ms)
        .join(BoardImage, BoardImage.id == BoardNote.board_image_id)
        .where(BoardNote.session_id == s.id)
    ).all()
    notes = db.scalars(select(Note).where(Note.session_id == s.id)).all()
    marks = db.scalars(select(Bookmark.at_ms).where(Bookmark.session_id == s.id)).all()
    return build(
        course_title=course.title if course else None,
        mode=s.mode,
        recorded_at=s.recorded_at,
        duration_ms=s.duration_ms,
        segments=[SegIn(t.start_ms, t.text, t.avg_logprob, str(t.id)) for t in segs],
        boards=[BoardIn(b.content_md, at, str(b.id)) for b, at in boards],
        notes=[NoteIn(n.text, n.at_ms, str(n.id)) for n in notes],
        bookmarks_ms=list(marks),
    )


GLOSSARY_MAX = 1000  # Gemini Transcribe `custom_vocabulary` sınırı (README §5.1)


def course_glossary(db: Session, s: StudySession) -> list[str]:
    """Ders sözlüğü (S9): önce kullanıcının derse yazdığı terimler, sonra dersin diğer oturumlarında
    çıkarılan kavramlar (önce önemli, sonra yeni olan). Büyük/küçük harf duyarsız tekil, en çok
    `GLOSSARY_MAX` terim. Derssiz oturumda boş.

    Özet/kart/test prompt'larına bağlam, Gemini Transcribe'a `custom_vocabulary` olarak gider;
    Whisper'ın `prompt` parametresine **verilmez** (ADR-002, `stt_groq.py`).
    """
    if s.course_id is None:
        return []
    course = db.get(Course, s.course_id)
    own = list(course.glossary or []) if course else []
    learned = db.scalars(
        select(Concept.term)
        .join(StudySession, StudySession.id == Concept.session_id)
        .where(StudySession.course_id == s.course_id, StudySession.id != s.id)
        .order_by(Concept.importance.desc(), Concept.created_at.desc())
    ).all()
    seen: set[str] = set()
    terms: list[str] = []
    for raw in [*own, *learned]:
        term = " ".join(str(raw).split())
        key = term.casefold()
        if term and key not in seen:
            seen.add(key)
            terms.append(term)
            if len(terms) >= GLOSSARY_MAX:
                break
    return terms


def glossary_line(terms: list[str]) -> str:
    """Görev bloğuna eklenen sözlük satırı (prompt kuralı: yazım ve bağlam için, kaynak değil)."""
    if not terms:
        return ""
    return "Ders sözlüğü (bu dersin önceki kayıtlarından; kaynak değildir): " + "; ".join(terms)


def record_usage(db: Session, session_id: uuid.UUID | None, job: Job, usage: Usage) -> None:
    cost = pricing.estimate(usage, pricing.load(get_settings().pricing_file))
    db.add(
        UsageEvent(
            session_id=session_id,
            job_id=job.id,
            provider=usage.provider,
            model=usage.model,
            input_tokens=usage.input_tokens + usage.cache_write_tokens,  # sütun: önbellekten okunmayan
            output_tokens=usage.output_tokens,
            cache_read_tokens=usage.cache_read_tokens,
            audio_seconds=usage.audio_seconds,
            cost_usd_estimate=round(cost, 5),
        )
    )


def card_target(duration_ms: int | None, note_words: int, has_transcript: bool) -> int:
    """README §5.4 madde 12 (yoğunluk ayarı Faz 7'de gelir)."""
    if not has_transcript:
        return max(3, min(30, round(note_words / 60)))
    minutes = (duration_ms or 0) / 60000
    return max(8, min(40, round(minutes / 2)))


def delete_synced(db: Session, model: Any, entity: str, *where: Any) -> int:
    """Telefona eşitlenen kayıtları siler ve tombstone bırakır (toplu DELETE tombstone yazmaz,
    eşitlenmiş eski kartlar telefonda kalırdı). ORM üzerinden gider: `change_seq` kilidi alınır."""
    rows = list(db.scalars(select(model).where(*where)))
    for row in rows:
        db.add(Tombstone(entity=entity, entity_id=row.id))
        db.delete(row)
    return len(rows)


def user_instruction(job: Job) -> str:
    """`regenerate` işinin isteğe bağlı kullanıcı talimatı (görev bloğuna eklenir)."""
    text = str((job.payload or {}).get("instruction") or "").strip()
    if not text:
        return ""
    return f"Kullanıcı talimatı (yalnızca içerik ve üslup için; yukarıdaki kurallar geçerli kalır): {text}"

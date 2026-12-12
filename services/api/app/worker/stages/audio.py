"""Ses aşamaları: `split`, `normalize`, `transcribe` (README §4.5).

Faz 1'de `AUDIO_BACKEND=passthrough`: içe aktarılan dosya tek segment sayılır ve normalize
dosyayı olduğu gibi kullanır. Faz 2'de ffmpeg ile gerçek bölme ve 16 kHz mono FLAC gelir.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import storage
from app.ids import uuid7
from app.models import AudioSegment, Course, Job, TranscriptSeg
from app.worker.stages.common import StageContext, StageError, get_session, record_usage

# Yazıya dökme sırasında geçici `idx` = seq * IDX_STRIDE + yerel sıra. Bütün segmentler bitince
# orkestratör `renumber_transcript` ile 0'dan başlayan kesintisiz sıraya çevirir.
IDX_STRIDE = 100_000


def split(db: Session, job: Job, ctx: StageContext) -> None:
    s = get_session(db, job)
    if not s.import_path:
        raise StageError("içe aktarılan dosya yok")
    if db.scalar(select(AudioSegment.id).where(AudioSegment.session_id == s.id)) is not None:
        return  # idempotent: zaten bölünmüş
    src = storage.abs_path(s.import_path)
    if not src.exists():
        raise StageError("içe aktarılan dosya diskte yok")
    if ctx.settings.audio_backend != "passthrough":
        raise NotImplementedError("ffmpeg ile bölme Faz 2.1'de")
    db.add(
        AudioSegment(
            id=uuid7(),
            session_id=s.id,
            seq=0,
            path=s.import_path,
            offset_ms=0,
            duration_ms=s.duration_ms or 0,
            sha256=s.import_sha256 or storage.sha256_file(src),
            bytes=src.stat().st_size,
        )
    )
    s.expected_segments = 1
    db.commit()


def _segment(db: Session, job: Job) -> AudioSegment:
    seg_id = job.payload.get("segment_id")
    seg = db.get(AudioSegment, uuid.UUID(str(seg_id))) if seg_id else None
    if seg is None:
        raise StageError(f"segment yok: {seg_id}")
    return seg


def normalize(db: Session, job: Job, ctx: StageContext) -> None:
    seg = _segment(db, job)
    if seg.normalized_path:
        return
    if not storage.abs_path(seg.path).exists():
        raise StageError("segment dosyası diskte yok")
    if ctx.settings.audio_backend != "passthrough":
        raise NotImplementedError("ffmpeg ile normalize Faz 2.2'de")
    seg.normalized_path = seg.path
    db.commit()


def transcribe(db: Session, job: Job, ctx: StageContext) -> None:
    seg = _segment(db, job)
    s = get_session(db, job)
    if not seg.normalized_path:
        raise StageError("segment henüz normalize edilmedi")
    course = db.get(Course, s.course_id) if s.course_id else None
    lang = None if s.source_lang == "auto" else s.source_lang
    # Ders sözlüğü yalnızca destekleyen sağlayıcıya gider; Whisper'a verilmez (ADR-002).
    vocabulary = list(course.glossary or []) if course and ctx.stt.name == "gemini" else []
    result = ctx.stt.transcribe(storage.abs_path(seg.normalized_path), lang=lang, vocabulary=vocabulary)

    db.execute(delete(TranscriptSeg).where(TranscriptSeg.audio_segment_id == seg.id))
    for i, r in enumerate(result.segments):
        db.add(
            TranscriptSeg(
                id=uuid7(),
                session_id=s.id,
                audio_segment_id=seg.id,
                idx=seg.seq * IDX_STRIDE + i,
                start_ms=seg.offset_ms + r.start_ms,
                end_ms=seg.offset_ms + r.end_ms,
                text=r.text.strip(),
                avg_logprob=r.avg_logprob,
            )
        )
    if s.source_lang == "auto" and result.language and seg.seq == 0:
        s.stats = {**(s.stats or {}), "detected_lang": result.language}
    seg.transcribed_at = datetime.now(UTC)
    record_usage(db, s.id, job, result.usage)
    db.commit()

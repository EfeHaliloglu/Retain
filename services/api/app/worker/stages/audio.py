"""Ses aşamaları: `split`, `normalize`, `transcribe` (README §4.5).

`AUDIO_BACKEND=passthrough` (yalnızca testler): içe aktarılan dosya tek segment sayılır ve
normalize dosyayı olduğu gibi kullanır.
"""

from __future__ import annotations

import itertools
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import storage
from app.audio import ffmpeg
from app.ids import uuid7
from app.models import AudioSegment, Job, TranscriptSeg
from app.worker.stages.common import StageContext, StageError, course_glossary, get_session, record_usage

# Yazıya dökme sırasında geçici `idx` = seq * IDX_STRIDE + yerel sıra. Bütün segmentler bitince
# orkestratör `renumber_transcript` ile 0'dan başlayan kesintisiz sıraya çevirir.
IDX_STRIDE = 100_000


def split(db: Session, job: Job, ctx: StageContext) -> None:
    """İçe aktarılan dosyayı ~5 dakikalık parçalara böler; kesme noktaları mümkünse sessizliğe
    denk gelir. Parçalar doğrudan 16 kHz mono FLAC yazılır, bu yüzden `normalize` atlanır.
    Hepsi-ya-hiç: önce bütün dosyalar yazılır, satırlar tek işlemde eklenir."""
    s = get_session(db, job)
    if not s.import_path:
        raise StageError("içe aktarılan dosya yok")
    if db.scalar(select(AudioSegment.id).where(AudioSegment.session_id == s.id)) is not None:
        return  # idempotent: zaten bölünmüş
    src = storage.abs_path(s.import_path)
    if not src.exists():
        raise StageError("içe aktarılan dosya diskte yok")

    if ctx.settings.audio_backend == "passthrough":
        pieces = [(0, s.duration_ms or 0, s.import_path)]
    else:
        duration, silences = ffmpeg.analyze(src)
        if duration <= 0:
            raise StageError("ses dosyası okunamadı (süre 0)")
        bounds = [0, *ffmpeg.plan_cuts(duration, silences), duration]
        pieces = []
        for seq, (a, b) in enumerate(itertools.pairwise(bounds)):
            dest = storage.session_dir(s.id) / "audio" / f"import-{seq:04d}.flac"
            ffmpeg.to_flac(src, dest, start_ms=a, end_ms=b)
            pieces.append((a, b - a, storage.rel_path(dest)))
        s.duration_ms = s.duration_ms or duration

    for seq, (offset, length, rel) in enumerate(pieces):
        p = storage.abs_path(rel)
        db.add(
            AudioSegment(
                id=uuid7(),
                session_id=s.id,
                seq=seq,
                path=rel,
                normalized_path=None if ctx.settings.audio_backend == "passthrough" else rel,
                offset_ms=offset,
                duration_ms=length,
                sha256=storage.sha256_file(p),
                bytes=p.stat().st_size,
            )
        )
    s.expected_segments = len(pieces)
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
    src = storage.abs_path(seg.path)
    if not src.exists():
        raise StageError("segment dosyası diskte yok")
    if ctx.settings.audio_backend == "passthrough":
        seg.normalized_path = seg.path
    else:
        dest = storage.session_dir(seg.session_id) / "normalized" / f"{seg.seq:04d}.flac"
        try:
            ffmpeg.to_flac(src, dest)
        except ffmpeg.FfmpegError as e:
            raise StageError(f"ses dosyası çözülemedi: {e}") from e
        seg.normalized_path = storage.rel_path(dest)
    db.commit()


def transcribe(db: Session, job: Job, ctx: StageContext) -> None:
    seg = _segment(db, job)
    s = get_session(db, job)
    if not seg.normalized_path:
        raise StageError("segment henüz normalize edilmedi")
    lang = None if s.source_lang == "auto" else s.source_lang
    # Ders sözlüğü (S9) her sağlayıcıya verilir ama yalnızca Gemini kullanır (`custom_vocabulary`).
    # Groq/Whisper onu hiçbir alana koymaz (ADR-002); Groq→Gemini yedeğinde de yalnızca Gemini alır.
    vocabulary = course_glossary(db, s)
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

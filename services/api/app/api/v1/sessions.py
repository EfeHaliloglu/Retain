from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Header, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import storage
from app.ai.pricing import BUDGET_EXCEEDED
from app.api.v1.schemas import (
    BoardNoteOut,
    BookmarkOut,
    CardOut,
    ConceptOut,
    FinalizeIn,
    ImageOut,
    NoteOut,
    QuizItemOut,
    RegenerateIn,
    SegmentOut,
    SessionOut,
    SessionPackage,
    SessionPut,
    StageProgress,
    StatusOut,
    SummaryOut,
    TranscriptSegOut,
)
from app.auth import DbDep, DeviceDep
from app.errors import Problem
from app.models import (
    AudioSegment,
    BoardImage,
    BoardNote,
    Bookmark,
    Card,
    Concept,
    Course,
    Job,
    Note,
    QuizItem,
    StudySession,
    Summary,
    Tombstone,
    TranscriptSeg,
)
from app.worker.orchestrator import advance_session
from app.worker.queue import enqueue, requeue_failed

router = APIRouter(prefix="/sessions", tags=["oturumlar"])

# Kayıt bittikten sonra değiştirilemeyecek alanlar (işleme başladıysa sonucu bozar).
_LOCKED_AFTER_FINALIZE = {"mode", "source_lang", "card_lang_mode", "live", "study_outputs"}


def get_session_or_404(db: Session, session_id: uuid.UUID) -> StudySession:
    s = db.get(StudySession, session_id)
    if s is None:
        raise Problem(404, "session_not_found", "Oturum bulunamadı")
    return s


@router.put("/{session_id}", response_model=SessionOut)
def put_session(
    session_id: uuid.UUID, body: SessionPut, db: DbDep, _device: DeviceDep, response: Response
) -> StudySession:
    if body.course_id is not None and db.get(Course, body.course_id) is None:
        raise Problem(422, "course_not_found", "Ders bulunamadı", f"course_id: {body.course_id}")
    s = db.get(StudySession, session_id)
    if s is None:
        fields = body.model_dump()
        if fields["study_outputs"] is None:
            fields["study_outputs"] = body.mode != "meeting"
        s = StudySession(id=session_id, status="recording", stats={}, **fields)
        db.add(s)
        response.status_code = 201
    else:
        data = body.model_dump(exclude_unset=True)
        if "study_outputs" in data and data["study_outputs"] is None:
            data["study_outputs"] = data.get("mode", s.mode) != "meeting"
        if s.finalized_at is not None:
            changed = {k for k in data.keys() & _LOCKED_AFTER_FINALIZE if getattr(s, k) != data[k]}
            if changed:
                raise Problem(
                    409, "session_locked", "Oturum işleniyor", f"değiştirilemez alanlar: {sorted(changed)}"
                )
        for k, v in data.items():
            setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return s


@router.get("/{session_id}", response_model=SessionPackage)
def get_package(session_id: uuid.UUID, db: DbDep, _device: DeviceDep) -> SessionPackage:
    s = get_session_or_404(db, session_id)

    def rows(model, *order):  # type: ignore[no-untyped-def]
        return db.scalars(select(model).where(model.session_id == s.id).order_by(*order)).all()

    return SessionPackage(
        session=SessionOut.model_validate(s),
        summary=SummaryOut.model_validate(sm) if (sm := db.get(Summary, s.id)) else None,
        concepts=[
            ConceptOut.model_validate(r) for r in rows(Concept, Concept.importance.desc(), Concept.term)
        ],
        cards=[
            CardOut.model_validate(r)
            for r in db.scalars(
                select(Card)
                .where(Card.session_id == s.id, Card.status != "deleted")
                .order_by(Card.created_at, Card.id)
            )
        ],
        quiz_items=[
            QuizItemOut.model_validate(r)
            for r in db.scalars(
                select(QuizItem)
                .where(QuizItem.session_id == s.id, QuizItem.status != "deleted")
                .order_by(QuizItem.created_at, QuizItem.id)
            )
        ],
        transcript=[TranscriptSegOut.model_validate(r) for r in rows(TranscriptSeg, TranscriptSeg.idx)],
        board_notes=[BoardNoteOut.model_validate(r) for r in rows(BoardNote)],
        notes=[NoteOut.model_validate(r) for r in rows(Note, Note.at_ms.nulls_last(), Note.created_at)],
        bookmarks=[BookmarkOut.model_validate(r) for r in rows(Bookmark, Bookmark.at_ms)],
        segments=[SegmentOut.model_validate(r) for r in rows(AudioSegment, AudioSegment.seq)],
        images=[ImageOut.model_validate(r) for r in rows(BoardImage, BoardImage.at_ms.nulls_last())],
    )


@router.delete("/{session_id}", status_code=204)
def delete_session(session_id: uuid.UUID, db: DbDep, _device: DeviceDep) -> Response:
    s = db.get(StudySession, session_id)
    if s is not None:
        db.delete(s)
        db.add(Tombstone(entity="sessions", entity_id=session_id))
        db.commit()
    storage.delete_session_files(session_id)
    return Response(status_code=204)


@router.post("/{session_id}/finalize", response_model=SessionOut)
def finalize(session_id: uuid.UUID, body: FinalizeIn, db: DbDep, _device: DeviceDep) -> StudySession:
    """Kayıt bitti: beklenen segment sayısını bildir. Bütün segmentler gelince işleme başlar.
    Oturum `failed` ise aynı çağrı "yeniden dene" anlamına gelir: hakkı biten işler kuyruğa döner."""
    s = get_session_or_404(db, session_id)
    if s.status == "failed":
        requeue_failed(db, s.id)
        s.status = "uploading" if s.import_path and not s.segments else "transcribing"
        s.error = None
        db.commit()
    elif s.status == "recording":
        has_input = (
            body.expected_segments > 0
            or s.import_path is not None
            or db.scalar(select(Note.id).where(Note.session_id == s.id).limit(1)) is not None
            or db.scalar(select(BoardImage.id).where(BoardImage.session_id == s.id).limit(1)) is not None
        )
        if not has_input:
            raise Problem(422, "empty_session", "Oturum boş", "Ses, fotoğraf veya not gerekli.")
        s.expected_segments = body.expected_segments if not s.import_path else s.expected_segments
        if body.duration_ms is not None:
            s.duration_ms = body.duration_ms
        s.finalized_at = datetime.now(UTC)
        s.status = "uploading"
        db.commit()
    # Diğer durumlarda finalize zaten yapılmış: idempotent, yalnızca durum döner.
    advance_session(db, s.id)
    db.refresh(s)
    return s


def _status(db: Session, s: StudySession) -> StatusOut:
    seg_total = s.expected_segments or 0
    seg_count = db.scalar(select(func.count()).where(AudioSegment.session_id == s.id)) or 0
    transcribed = (
        db.scalar(
            select(func.count()).where(
                AudioSegment.session_id == s.id, AudioSegment.transcribed_at.is_not(None)
            )
        )
        or 0
    )
    img_total = db.scalar(select(func.count()).where(BoardImage.session_id == s.id)) or 0
    img_done = (
        db.scalar(
            select(func.count()).where(BoardImage.session_id == s.id, BoardImage.processed_at.is_not(None))
        )
        or 0
    )
    done_kinds = set(db.scalars(select(Job.kind).where(Job.session_id == s.id, Job.status == "done")))
    finished = s.status in ("ready", "partial")
    stages = [
        StageProgress(
            key="upload", done=min(seg_count, max(seg_total, seg_count)), total=max(seg_total, seg_count)
        ),
        StageProgress(key="transcribe", done=transcribed, total=max(seg_total, seg_count)),
        StageProgress(key="board", done=img_done, total=img_total),
    ]
    # Kart ve test kapalıysa (toplantı, README §5.8) o aşamalar hiç koşmaz; listede de yok.
    for kind in ("consolidate", "cards", "quiz", "verify") if s.study_outputs else ("consolidate",):
        stages.append(StageProgress(key=kind, done=int(finished or kind in done_kinds), total=1))
    drafts = db.scalar(select(func.count()).where(Card.session_id == s.id, Card.status == "draft")) or 0
    error = s.error
    if error is None and not finished:
        waiting = db.scalar(
            select(Job.id).where(Job.session_id == s.id, Job.status == "queued", Job.error == BUDGET_EXCEEDED)
        )
        error = BUDGET_EXCEEDED if waiting is not None else None
    regenerating = sorted(
        k
        for k in db.scalars(
            select(Job.dedupe_key).where(
                Job.session_id == s.id, Job.kind == "regenerate", Job.status.in_(("queued", "running"))
            )
        )
        if k
    )
    return StatusOut(
        status=s.status,  # type: ignore[arg-type]
        stages=stages,
        regenerating=regenerating,
        drafts_available=drafts,
        eta_seconds=None,
        error=error,
    )


@router.post("/{session_id}/regenerate", response_model=StatusOut, status_code=202)
def regenerate(session_id: uuid.UUID, body: RegenerateIn, db: DbDep, _device: DeviceDep) -> StatusOut:
    """Özeti, kartları veya testi yeniden üret. Aynı hedef zaten sıradaysa yeni iş eklenmez."""
    s = get_session_or_404(db, session_id)
    if s.status not in ("ready", "partial"):
        raise Problem(409, "session_busy", "Oturum henüz hazır değil", "İşleme bitince tekrar dene.")
    payload: dict[str, str] = {"target": body.target}
    if body.instruction and body.instruction.strip():
        payload["instruction"] = body.instruction.strip()
    enqueue(db, s.id, "regenerate", dedupe_key=body.target, payload=payload)
    db.commit()
    return _status(db, s)


@router.get("/{session_id}/status", response_model=StatusOut)
def status(
    session_id: uuid.UUID,
    db: DbDep,
    _device: DeviceDep,
    response: Response,
    if_none_match: Annotated[str | None, Header()] = None,
) -> StatusOut | Response:
    """İşleme ekranı bunu 2 saniyede bir yoklar; değişiklik yoksa `304` gövdesiz döner."""
    s = get_session_or_404(db, session_id)
    out = _status(db, s)
    etag = '"' + hashlib.sha256(json.dumps(out.model_dump(), sort_keys=True).encode()).hexdigest()[:20] + '"'
    if if_none_match == etag:
        return Response(status_code=304, headers={"ETag": etag})
    response.headers["ETag"] = etag
    return out

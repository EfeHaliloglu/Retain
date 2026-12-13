"""`advance_session()`: oturum durum makinesinin tek merkezi (README §4.3, §4.4).

Her aşama bitince, her yükleme ve `finalize` çağrısından sonra çalışır. Önkoşulları veriye
bakarak denetler, eksik işleri kuyruğa ekler ve durumu ilerletir. Kuyruğa ekleme idempotent
olduğundan istendiği kadar çağrılabilir; oturum satırı kilitlendiği için iki worker aynı anda
aynı geçişi yapamaz.

    recording ─finalize→ uploading ─segmentler tamam→ transcribing ─döküm+tahta→ generating
    generating ─consolidate→ cards+quiz → verifying ─verify→ finalize → ready | partial
    (döküm veya consolidate kalıcı başarısız → failed; cards/quiz/verify başarısız → partial)
"""

from __future__ import annotations

import uuid

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.models import AudioSegment, BoardImage, Job, StudySession
from app.worker.queue import enqueue

FATAL_KINDS = ("split", "normalize", "transcribe", "board", "consolidate")
SOFT_KINDS = ("cards", "quiz", "verify")


def _job_states(db: Session, session_id: uuid.UUID) -> dict[tuple[str, str], str]:
    """(tür, anahtar) → en anlamlı durum. Aynı anahtarla birden çok kayıt olabilir (yeniden dene);
    biri `done` ise iş yapılmıştır."""
    rank = {"done": 3, "running": 2, "queued": 1, "failed": 0}
    out: dict[tuple[str, str], str] = {}
    for kind, key, status in db.execute(
        select(Job.kind, Job.dedupe_key, Job.status).where(Job.session_id == session_id)
    ):
        cur = out.get((kind, key))
        if cur is None or rank[status] > rank[cur]:
            out[(kind, key)] = status
    return out


def _state(states: dict[tuple[str, str], str], kind: str, key: str = "") -> str | None:
    return states.get((kind, key))


def renumber_transcript(db: Session, session_id: uuid.UUID) -> None:
    """Geçici `idx` değerlerini başlangıç zamanına göre 0, 1, 2… yapar. Benzersizlik kısıtı
    satır satır denetlendiği için önce negatif değerlere, sonra yerine taşınır."""
    db.execute(
        text(
            """
            UPDATE transcript_segs t SET idx = -1 - r.rn
            FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY start_ms, idx) - 1 AS rn
                  FROM transcript_segs WHERE session_id = :sid) r
            WHERE t.id = r.id
            """
        ),
        {"sid": session_id},
    )
    db.execute(text("UPDATE transcript_segs SET idx = -1 - idx WHERE session_id = :sid"), {"sid": session_id})


def _fail(s: StudySession, reason: str) -> None:
    s.status = "failed"
    s.error = reason


def advance_session(db: Session, session_id: uuid.UUID) -> str | None:
    s = db.scalar(
        select(StudySession)
        .where(StudySession.id == session_id)
        .with_for_update()
        .execution_options(populate_existing=True)  # oturumdaki bayat kopyayı tazele
    )
    if s is None:
        db.rollback()
        return None
    try:
        _advance(db, s)
        db.commit()
        return s.status
    except Exception:
        db.rollback()
        raise


def _advance(db: Session, s: StudySession) -> None:
    states = _job_states(db, s.id)

    if s.status == "uploading":
        segments = db.scalar(select(func.count()).where(AudioSegment.session_id == s.id)) or 0
        if s.import_path and segments == 0:
            if _state(states, "split") == "failed":
                return _fail(s, "İçe aktarılan dosya bölünemedi.")
            enqueue(db, s.id, "split")
            return None
        if s.finalized_at is None or segments < (s.expected_segments or 0):
            return None
        s.status = "transcribing"

    if s.status == "transcribing":
        segs = db.scalars(select(AudioSegment).where(AudioSegment.session_id == s.id)).all()
        images = db.scalars(select(BoardImage).where(BoardImage.session_id == s.id)).all()
        pending = False
        for seg in segs:
            key = str(seg.id)
            if not seg.normalized_path:
                pending = True
                if _state(states, "normalize", key) == "failed":
                    return _fail(s, f"{seg.seq}. ses parçası işlenemedi.")
                enqueue(db, s.id, "normalize", dedupe_key=key, payload={"segment_id": key})
            elif seg.transcribed_at is None:
                pending = True
                if _state(states, "transcribe", key) == "failed":
                    return _fail(s, f"{seg.seq}. ses parçası yazıya dökülemedi.")
                enqueue(db, s.id, "transcribe", dedupe_key=key, payload={"segment_id": key})
        for img in images:
            key = str(img.id)
            if img.processed_at is None:
                if _state(states, "board", key) == "failed":
                    continue  # okunamayan fotoğraf oturumu düşürmez; tahta notu olmadan devam
                pending = True
                enqueue(db, s.id, "board", dedupe_key=key, payload={"image_id": key})
        if pending:
            return None
        renumber_transcript(db, s.id)
        s.status = "generating"

    if s.status == "generating":
        consolidate = _state(states, "consolidate")
        if consolidate == "failed":
            return _fail(s, "Özet üretilemedi.")
        if consolidate != "done":
            enqueue(db, s.id, "consolidate")
            return None
        waiting = False
        for kind in ("cards", "quiz") if s.study_outputs else ():
            st = _state(states, kind)
            if st is None or st in ("queued", "running"):
                waiting = True
                enqueue(db, s.id, kind)
        if waiting:
            return None
        s.status = "verifying"

    if s.status == "verifying":
        if not s.study_outputs:  # doğrulanacak kart ve soru yok
            enqueue(db, s.id, "finalize", payload={"partial": False})
            return None
        verify = _state(states, "verify")
        if verify is None or verify in ("queued", "running"):
            enqueue(db, s.id, "verify")
            return None
        failed = [k for k in SOFT_KINDS if _state(states, k) == "failed"]
        if failed:
            s.error = "Bazı çıktılar üretilemedi: " + ", ".join(failed)
        enqueue(db, s.id, "finalize", payload={"partial": bool(failed)})
    return None

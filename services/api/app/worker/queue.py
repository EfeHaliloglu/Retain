"""PostgreSQL üzerinde iş kuyruğu (README §4.4).

- İş alma `FOR UPDATE SKIP LOCKED`: birden çok worker aynı işi almaz, birbirini beklemez.
- Hata: üstel geri çekilme (5 s, 30 s, 2 dk, 10 dk, 30 dk), en fazla 5 deneme.
- `RetryLater` (kota/yoğunluk): hak düşmeden `retry_after` sonra tekrar.
- 10 dakikadan uzun `running` kalan iş (worker çökmüş) yeniden `queued` olur.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Job

BACKOFF_SECONDS = (5, 30, 120, 600, 1800)
MAX_ATTEMPTS = len(BACKOFF_SECONDS)


def now() -> datetime:
    return datetime.now(UTC)


def enqueue(
    db: Session,
    session_id: uuid.UUID | None,
    kind: str,
    *,
    dedupe_key: str = "",
    payload: dict[str, Any] | None = None,
    delay_s: float = 0,
) -> bool:
    """İşi kuyruğa ekler. Aynı (oturum, tür, anahtar) zaten kuyrukta veya çalışıyorsa hiçbir şey
    yapmaz ve False döner; böylece orkestratör istediği kadar çağrılabilir."""
    stmt = (
        insert(Job)
        .values(
            id=uuid.uuid4(),
            session_id=session_id,
            kind=kind,
            dedupe_key=dedupe_key,
            payload=payload or {},
            status="queued",
            attempts=0,
            run_after=now() + timedelta(seconds=delay_s),
        )
        .on_conflict_do_nothing(
            index_elements=["session_id", "kind", "dedupe_key"],
            # Kısmi indeksin koşuluyla birebir aynı metin olmalı; parametreli ifade eşleşmez.
            index_where=text("status IN ('queued', 'running')"),
        )
        .returning(Job.id)
    )
    return db.execute(stmt).scalar_one_or_none() is not None


def claim(db: Session, worker_id: str, kinds: list[str] | None = None) -> Job | None:
    q = (
        select(Job)
        .where(Job.status == "queued", Job.run_after <= now())
        .order_by(Job.run_after, Job.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    if kinds:
        q = q.where(Job.kind.in_(kinds))
    job = db.scalar(q)
    if job is None:
        return None
    job.status = "running"
    job.locked_by = worker_id
    job.locked_at = now()
    job.attempts += 1
    db.commit()
    return job


def complete(db: Session, job: Job) -> None:
    job.status = "done"
    job.locked_by = None
    job.locked_at = None
    job.error = None
    db.commit()


def fail(db: Session, job: Job, error: str) -> bool:
    """Başarısız denemeyi kaydeder. Tekrar denenecekse True, hakkı bittiyse False döner."""
    job.locked_by = None
    job.locked_at = None
    job.error = error[:4000]
    if job.attempts >= MAX_ATTEMPTS:
        job.status = "failed"
        db.commit()
        return False
    job.status = "queued"
    job.run_after = now() + timedelta(seconds=BACKOFF_SECONDS[job.attempts - 1])
    db.commit()
    return True


def postpone(db: Session, job: Job, retry_after: float, reason: str) -> None:
    """Kota veya yoğunluk: denemeyi geri ver ve bekle."""
    job.status = "queued"
    job.attempts = max(0, job.attempts - 1)
    job.locked_by = None
    job.locked_at = None
    job.error = reason
    job.run_after = now() + timedelta(seconds=max(1.0, retry_after))
    db.commit()


def reap_stale(db: Session, lock_timeout: timedelta) -> int:
    """Çok uzun süredir `running` olan işleri (worker çökmüş) kuyruğa geri koyar."""
    res = db.execute(
        update(Job)
        .where(Job.status == "running", Job.locked_at < now() - lock_timeout)
        .values(status="queued", locked_by=None, locked_at=None, run_after=now(), error="reaped")
    )
    db.commit()
    return res.rowcount or 0  # type: ignore[attr-defined]


def requeue_failed(db: Session, session_id: uuid.UUID) -> int:
    """Oturumun hakkı bitmiş işlerini sıfır denemeyle tekrar kuyruğa alır ("yeniden dene")."""
    jobs = db.scalars(select(Job).where(Job.session_id == session_id, Job.status == "failed")).all()
    for j in jobs:
        active = db.scalar(
            select(Job.id).where(
                Job.session_id == session_id,
                Job.kind == j.kind,
                Job.dedupe_key == j.dedupe_key,
                Job.status.in_(["queued", "running"]),
            )
        )
        if active is None:
            j.status = "queued"
            j.attempts = 0
            j.error = None
            j.run_after = now()
    db.commit()
    return len(jobs)

"""Kuyruk (tekilleştirme, geri çekilme, erteleme, takılı iş, eşzamanlı alma) ve senkron imleci."""

from __future__ import annotations

import threading
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app import db as dbmod
from app.ids import uuid7
from app.models import Job, StudySession
from app.worker import queue
from tests.conftest import new_session


def _session(db: Session) -> StudySession:
    s = StudySession(id=uuid7(), status="recording", stats={})
    db.add(s)
    db.commit()
    return s


def test_enqueue_dedupes_active_jobs(db: Session) -> None:
    s = _session(db)
    assert queue.enqueue(db, s.id, "transcribe", dedupe_key="a")
    assert not queue.enqueue(db, s.id, "transcribe", dedupe_key="a")
    assert queue.enqueue(db, s.id, "transcribe", dedupe_key="b")
    db.commit()
    job = queue.claim(db, "w")
    assert job is not None
    queue.complete(db, job)
    # Biten işin aynısı tekrar kuyruğa girebilir (ör. yeniden üretim).
    assert queue.enqueue(db, s.id, "transcribe", dedupe_key=job.dedupe_key)


def test_backoff_and_max_attempts(db: Session) -> None:
    s = _session(db)
    queue.enqueue(db, s.id, "cards")
    db.commit()
    delays = []
    retry, job = True, None
    for _ in range(queue.MAX_ATTEMPTS):
        db.execute(update(Job).values(run_after=queue.now()))
        db.commit()
        job = queue.claim(db, "w")
        assert job is not None
        retry = queue.fail(db, job, "hata")
        delays.append(round((job.run_after - queue.now()).total_seconds()))
    assert not retry and job is not None
    assert job.status == "failed" and job.attempts == 5
    assert delays[:4] == [5, 30, 120, 600]


def test_postpone_does_not_consume_attempt(db: Session) -> None:
    s = _session(db)
    queue.enqueue(db, s.id, "consolidate")
    db.commit()
    job = queue.claim(db, "w")
    assert job is not None and job.attempts == 1
    queue.postpone(db, job, 42, "rate_limited")
    assert job.attempts == 0 and job.status == "queued"
    assert 40 <= (job.run_after - queue.now()).total_seconds() <= 42
    assert queue.claim(db, "w") is None  # henüz zamanı gelmedi


def test_reap_stale_running_jobs(db: Session) -> None:
    s = _session(db)
    queue.enqueue(db, s.id, "quiz")
    db.commit()
    job = queue.claim(db, "çöken-worker")
    assert job is not None
    db.execute(update(Job).values(locked_at=queue.now() - timedelta(minutes=11)))
    db.commit()
    assert queue.reap_stale(db, timedelta(minutes=10)) == 1
    again = queue.claim(db, "yeni-worker")
    assert again is not None and again.id == job.id and again.locked_by == "yeni-worker"


def test_concurrent_claim_never_double_assigns(db: Session) -> None:
    s = _session(db)
    for i in range(20):
        queue.enqueue(db, s.id, "transcribe", dedupe_key=str(i))
    db.commit()
    claimed: list[str] = []
    lock = threading.Lock()

    def worker(name: str) -> None:
        with dbmod.session_factory()() as own:
            while (job := queue.claim(own, name)) is not None:
                with lock:
                    claimed.append(job.dedupe_key)

    threads = [threading.Thread(target=worker, args=(f"w{i}",)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(claimed, key=int) == [str(i) for i in range(20)]


def test_sync_paging_and_tombstones(client: TestClient, auth: dict[str, str]) -> None:
    cid = str(uuid7())
    client.post("/v1/courses", headers=auth, json={"id": cid, "title": "Fizik"})
    sids = [new_session(client, auth, course_id=cid) for _ in range(3)]

    r = client.get("/v1/sync?cursor=0", headers=auth).json()
    assert [c["id"] for c in r["courses"]] == [cid]
    assert {s["id"] for s in r["sessions"]} == set(sids)
    assert not r["has_more"]
    cursor = r["cursor"]

    assert client.get(f"/v1/sync?cursor={cursor}", headers=auth).json()["sessions"] == []

    # Sayfalama: limit=2 ile 4 kayıt iki sayfada, hiçbiri atlanmadan gelir.
    seen: list[str] = []
    cur, pages = 0, 0
    while True:
        page = client.get(f"/v1/sync?cursor={cur}&limit=2", headers=auth).json()
        seen += [c["id"] for c in page["courses"]] + [s["id"] for s in page["sessions"]]
        cur, pages = page["cursor"], pages + 1
        if not page["has_more"]:
            break
    assert sorted(seen) == sorted([cid, *sids]) and pages == 2

    client.put(f"/v1/sessions/{sids[0]}", headers=auth, json={"title": "Güncellendi"})
    client.delete(f"/v1/sessions/{sids[1]}", headers=auth)
    r = client.get(f"/v1/sync?cursor={cursor}", headers=auth).json()
    assert [s["title"] for s in r["sessions"]] == ["Güncellendi"]
    assert r["deleted"] == [
        {"entity": "sessions", "id": sids[1], "change_seq": r["deleted"][0]["change_seq"]}
    ]
    assert r["cursor"] > cursor

"""Uçtan uca sahte hat: segmentli kayıt, içe aktarılan dosya, yalnızca not ve yalnızca fotoğraf
oturumları `ready` durumuna ulaşmalı ve bütün çıktılar şemaya uygun, kaynağa bağlı olmalı."""

from __future__ import annotations

import io
import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.schemas import SessionPackage
from app.ids import uuid7
from app.models import Job, StudySession
from tests.conftest import FAKE_AUDIO, new_session, sha, upload_segment
from tests.test_api import _jpeg_with_exif


def _package(client: TestClient, auth: dict[str, str], sid: str) -> SessionPackage:
    r = client.get(f"/v1/sessions/{sid}", headers=auth)
    assert r.status_code == 200, r.text
    return SessionPackage.model_validate(r.json())


def _all_ids(pkg: SessionPackage) -> set[str]:
    n_seg = len(pkg.transcript)
    width = 3 if n_seg <= 1000 else 4
    ids = {f"s{i:0{width}d}" for i in range(n_seg)}
    ids |= {f"b{i:02d}" for i in range(1, len(pkg.board_notes) + 1)}
    ids |= {f"n{i:02d}" for i in range(1, len(pkg.notes) + 1)}
    return ids


def _assert_grounded(pkg: SessionPackage) -> None:
    ids = _all_ids(pkg)
    assert pkg.summary is not None
    assert pkg.cards and pkg.quiz_items
    for item in [*pkg.cards, *pkg.quiz_items, *pkg.concepts]:
        assert item.source_ids, item
        assert set(item.source_ids) <= ids, (item.source_ids, ids)
    for q in pkg.quiz_items:
        if q.type == "mcq":
            assert q.options is not None and len(q.options) == 4
            assert q.correct_index is not None and 0 <= q.correct_index < 4


def test_recorded_session_end_to_end(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    cid = str(uuid7())
    client.post("/v1/courses", headers=auth, json={"id": cid, "title": "Fizik 1"})
    sid = new_session(client, auth, course_id=cid, source_lang="tr")
    for seq in range(3):
        assert upload_segment(client, auth, sid, seq).status_code == 201
    client.put(f"/v1/sessions/{sid}/bookmarks", headers=auth, json=[{"at_ms": 40_000}])

    r = client.post(
        f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 3, "duration_ms": 90_000}
    )
    assert r.json()["status"] == "transcribing"
    run_jobs()

    pkg = _package(client, auth, sid)
    assert pkg.session.status == "ready", pkg.session.error
    # 3 parça × 4 fixture segmenti, offset eklenmiş, 0'dan kesintisiz numaralı
    assert [t.idx for t in pkg.transcript] == list(range(12))
    assert [t.start_ms for t in pkg.transcript][4] == 30_000
    assert pkg.session.title == "Temel büyüklükler ve birimler"
    assert pkg.session.stats["verify"]["grounded_ratio"] == 1.0
    assert pkg.session.stats["counts"] == {"cards": 3, "quiz_items": 3}
    _assert_grounded(pkg)
    assert {c.concept_id is not None for c in pkg.cards} == {True}


def test_segments_may_arrive_after_finalize(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    r = client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 2})
    assert r.json()["status"] == "uploading"
    run_jobs()
    assert _package(client, auth, sid).session.status == "uploading"
    upload_segment(client, auth, sid, 1)
    run_jobs()
    assert _package(client, auth, sid).session.status == "ready"


def test_imported_file_session(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    sid = new_session(client, auth)
    r = client.put(
        f"/v1/sessions/{sid}/import",
        headers=auth,
        files={"file": ("ders.m4a", io.BytesIO(FAKE_AUDIO), "audio/mp4")},
        data={"sha256": sha(FAKE_AUDIO), "duration_ms": "3600000"},
    )
    assert r.status_code == 200, r.text
    again = client.put(
        f"/v1/sessions/{sid}/import",
        headers=auth,
        files={"file": ("ders.m4a", io.BytesIO(FAKE_AUDIO), "audio/mp4")},
        data={"sha256": sha(FAKE_AUDIO)},
    )
    assert again.status_code == 200  # aynı dosya: idempotent
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert pkg.session.status == "ready", pkg.session.error
    assert len(pkg.segments) == 1 and pkg.session.expected_segments == 1
    _assert_grounded(pkg)


def test_note_only_session(client: TestClient, auth: dict[str, str], run_jobs: Any, llm: Any) -> None:
    sid = new_session(client, auth)
    client.put(
        f"/v1/sessions/{sid}/notes",
        headers=auth,
        json=[
            {"id": str(uuid7()), "text": "Temel büyüklükler: kütle, uzunluk, zaman. Sınavda çıkacak."},
            {"id": str(uuid7()), "text": "Kilogram SI'da kütle birimi."},
        ],
    )
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert pkg.session.status == "ready", pkg.session.error
    assert pkg.transcript == []
    _assert_grounded(pkg)
    assert {sid_ for c in pkg.cards for sid_ in c.source_ids} <= {"n01", "n02"}


def test_meeting_skips_cards_and_quiz_by_default(
    client: TestClient, auth: dict[str, str], run_jobs: Any, llm: Any
) -> None:
    """README §5.8: toplantıda kart ve test varsayılan kapalı; açıkça istenirse üretilir."""
    note = [{"id": str(uuid7()), "text": "Karar: sürüm cuma çıkacak. Ayşe notları paylaşacak."}]
    off = new_session(client, auth, mode="meeting")
    on = new_session(client, auth, mode="meeting", study_outputs=True)
    for sid in (off, on):
        client.put(f"/v1/sessions/{sid}/notes", headers=auth, json=[{**note[0], "id": str(uuid7())}])
        client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    run_jobs()
    quiet, full = _package(client, auth, off), _package(client, auth, on)
    assert quiet.session.status == "ready", quiet.session.error
    assert quiet.session.study_outputs is False
    assert quiet.summary is not None and quiet.cards == [] and quiet.quiz_items == []
    stages = client.get(f"/v1/sessions/{off}/status", headers=auth).json()["stages"]
    assert "cards" not in {st["key"] for st in stages}
    assert full.session.study_outputs is True
    _assert_grounded(full)
    lecture = new_session(client, auth)
    assert _package(client, auth, lecture).session.study_outputs is True


def test_photo_only_session(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    sid = new_session(client, auth)
    for _ in range(2):
        client.put(
            f"/v1/sessions/{sid}/images/{uuid7()}",
            headers=auth,
            files={"file": ("t.jpg", io.BytesIO(_jpeg_with_exif()), "image/jpeg")},
        )
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert pkg.session.status == "ready", pkg.session.error
    assert len(pkg.board_notes) == 2
    _assert_grounded(pkg)


def test_status_endpoint_and_etag(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 2})
    r = client.get(f"/v1/sessions/{sid}/status", headers=auth)
    stages = {s["key"]: (s["done"], s["total"]) for s in r.json()["stages"]}
    assert stages["upload"] == (1, 2) and stages["cards"] == (0, 1)
    etag = r.headers["etag"]
    same = client.get(f"/v1/sessions/{sid}/status", headers={**auth, "If-None-Match": etag})
    assert same.status_code == 304 and same.content == b""

    upload_segment(client, auth, sid, 1)
    run_jobs()
    r = client.get(f"/v1/sessions/{sid}/status", headers={**auth, "If-None-Match": etag})
    assert r.status_code == 200 and r.json()["status"] == "ready"
    assert all(s["done"] == s["total"] for s in r.json()["stages"])


def test_invalid_citations_are_removed(
    client: TestClient, auth: dict[str, str], run_jobs: Any, llm: Any
) -> None:
    llm.overrides["CardsOutput"] = {
        "cards": [
            {
                "concept_term": None,
                "type": "basic",
                "front": "Uydurma?",
                "back": "Evet",
                "extra": None,
                "bloom": "remember",
                "source_ids": ["s999"],
                "covers_bookmark": None,
            },
            {
                "concept_term": None,
                "type": "basic",
                "front": "Kısmen?",
                "back": "Evet",
                "extra": None,
                "bloom": "remember",
                "source_ids": ["s999", "@0"],
                "covers_bookmark": None,
            },
            {
                "concept_term": None,
                "type": "basic",
                "front": "Gerçek?",
                "back": "Evet",
                "extra": None,
                "bloom": "remember",
                "source_ids": ["@1"],
                "covers_bookmark": None,
            },
        ]
    }
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert [c.front for c in pkg.cards] == ["Kısmen?", "Gerçek?"]
    assert pkg.cards[0].source_ids == ["s000"]
    assert pkg.session.stats["verify"]["dropped"] == 1


def test_verify_verdicts_applied(client: TestClient, auth: dict[str, str], run_jobs: Any, llm: Any) -> None:
    llm.overrides["VerifyOutput"] = {
        "verdicts": [
            {"item_id": "c0", "verdict": "unsupported", "note": "kaynakta yok"},
            {"item_id": "c1", "verdict": "partial", "note": "eksik"},
            # c2 ve sorular için karar gelmiyor → kontrol edilmeli
        ]
    }
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert len(pkg.cards) == 2
    assert {c.status for c in pkg.cards} == {"needs_review"}
    assert pkg.session.stats["verify"]["supported"] == 0


def test_transcribe_failure_then_retry(
    client: TestClient, auth: dict[str, str], run_jobs: Any, ctx: Any, db: Session
) -> None:
    class Broken:
        name = "broken"

        def transcribe(self, *a: Any, **k: Any) -> Any:
            raise ConnectionError("ağ yok")

    good = ctx.stt
    ctx.stt = Broken()
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    s = db.get(StudySession, uuid.UUID(sid))
    db.refresh(s)
    assert s is not None and s.status == "failed" and "yazıya dökülemedi" in (s.error or "")
    job = db.scalar(select(Job).where(Job.kind == "transcribe"))
    assert job is not None and job.attempts == 5 and "ConnectionError" in (job.error or "")

    ctx.stt = good
    r = client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    assert r.json()["status"] == "transcribing" and r.json()["error"] is None
    run_jobs()
    assert _package(client, auth, sid).session.status == "ready"


def test_rejected_request_fails_without_retry(
    client: TestClient, auth: dict[str, str], run_jobs: Any, ctx: Any, db: Session
) -> None:
    from app.ai.providers.http import ProviderRejected

    class Rejecting:
        name = "rejecting"
        calls = 0

        def transcribe(self, *a: Any, **k: Any) -> Any:
            self.calls += 1
            raise ProviderRejected(401, "invalid x-api-key")

    ctx.stt = stt = Rejecting()
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    job = db.scalar(select(Job).where(Job.kind == "transcribe"))
    assert job is not None and job.status == "failed" and "ProviderRejected" in (job.error or "")
    assert stt.calls == 1  # tekrar denenmedi
    s = db.get(StudySession, uuid.UUID(sid))
    db.refresh(s)
    assert s is not None and s.status == "failed"


def test_quiz_failure_gives_partial(
    client: TestClient, auth: dict[str, str], run_jobs: Any, llm: Any
) -> None:
    llm.overrides["QuizOutput"] = {"items": "bozuk"}  # şemaya uymayan yanıt
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    pkg = _package(client, auth, sid)
    assert pkg.session.status == "partial"
    assert "quiz" in (pkg.session.error or "")
    assert pkg.cards and not pkg.quiz_items


def test_delete_session_removes_files(client: TestClient, auth: dict[str, str]) -> None:
    from app import storage

    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    folder = storage.session_dir(uuid.UUID(sid))
    assert folder.exists()
    assert client.delete(f"/v1/sessions/{sid}", headers=auth).status_code == 204
    assert not folder.exists()
    assert client.get(f"/v1/sessions/{sid}", headers=auth).status_code == 404
    assert client.delete(f"/v1/sessions/{sid}", headers=auth).status_code == 204  # idempotent


def _live_cards(db: Session, sid: str) -> list[Any]:
    from app.models import Card

    db.expire_all()
    return list(db.scalars(select(Card).where(Card.session_id == uuid.UUID(sid), Card.status != "deleted")))


def test_long_session_uses_chapter_groups_and_dedupes(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any, llm: Any
) -> None:
    sid = new_session(client, auth)
    for seq in range(2):
        assert upload_segment(client, auth, sid, seq, duration_ms=50 * 60_000).status_code == 201
    client.post(
        f"/v1/sessions/{sid}/finalize",
        headers=auth,
        json={"expected_segments": 2, "duration_ms": 100 * 60_000},
    )
    run_jobs()
    names = [name for name, _ in llm.calls]
    assert names.count("CardsOutput") == 2 and names.count("QuizOutput") == 2  # 2 bölüm grubu
    # Sahte model her grupta aynı kartları döndürür: ikinci grubun kartları tekrar olarak ayıklanır.
    assert len(_live_cards(db, sid)) == 3
    s = db.get(StudySession, uuid.UUID(sid))
    assert s is not None and s.status == "ready"
    assert s.stats["verify"]["duplicates"] == 6  # 3 kart + 3 soru


def test_cards_already_in_course_are_not_repeated(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any
) -> None:
    cid = str(uuid7())
    client.post("/v1/courses", headers=auth, json={"id": cid, "title": "Fizik 1"})
    sids = []
    for _ in range(2):
        sid = new_session(client, auth, course_id=cid)
        upload_segment(client, auth, sid, 0)
        client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
        run_jobs()
        sids.append(sid)
    assert len(_live_cards(db, sids[0])) == 3
    assert _live_cards(db, sids[1]) == []  # aynı ders, aynı kartlar → yeniden eklenmez


def test_normalize_for_dedupe() -> None:
    from rapidfuzz import fuzz

    from app.worker.stages.verify import normalize

    assert normalize("Kütlenin SI birimi {{c1::kilogram::birim}}dır!") == "kütlenin si birimi kilogramdır"
    a = normalize("Newton'un ikinci yasası nedir? F = m·a")
    b = normalize("Newton’un ikinci yasası nedir?  F=m·a")
    assert fuzz.token_set_ratio(a, b) > 90
    assert fuzz.token_set_ratio(normalize("Kütle nedir? Madde miktarı"), normalize("Zaman nedir? Süre")) < 90

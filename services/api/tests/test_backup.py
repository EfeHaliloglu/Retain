"""Faz 9.3 (tekrar geçmişi yedeği) ve Faz 9.4 (sunucu backup/cleanup CLI) testleri."""

from __future__ import annotations

import tarfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import cli, storage
from app.ids import uuid7
from app.models import StudySession as SessionModel


def test_review_state_backup_roundtrip(client: TestClient, auth: dict[str, str]) -> None:
    # Başlangıçta yedek yok -> 404
    r0 = client.get("/v1/backup/review-state", headers=auth)
    assert r0.status_code == 404

    payload = {
        "schema_version": 1,
        "exported_at": "2026-12-16T20:00:00Z",
        "card_state": [
            {"cardId": "c1", "due": 1797451200000, "state": 2, "reps": 3, "lapses": 0, "fsrs": {}}
        ],
        "review_logs": [
            {"id": "l1", "cardId": "c1", "rating": 3, "state": 0, "reviewedAt": 1797451200000, "fsrs": {}}
        ],
        "quiz_attempts": [],
        "schedule_slots": [],
    }
    r1 = client.put("/v1/backup/review-state", headers=auth, json=payload)
    assert r1.status_code == 200, r1.text
    meta = r1.json()
    assert meta["schema_version"] == 1
    assert meta["counts"] == {"card_state": 1, "review_logs": 1, "quiz_attempts": 0, "schedule_slots": 0}

    r2 = client.get("/v1/backup/review-state", headers=auth)
    assert r2.status_code == 200, r2.text
    got = r2.json()
    assert got["schema_version"] == 1
    assert len(got["card_state"]) == 1
    assert got["card_state"][0]["cardId"] == "c1"
    assert got["saved_at"]


def test_review_state_backup_requires_auth_and_valid_schema(client: TestClient, auth: dict[str, str]) -> None:
    assert client.get("/v1/backup/review-state").status_code == 401
    bad = client.put(
        "/v1/backup/review-state",
        headers=auth,
        json={"schema_version": 0, "exported_at": "2026-12-16T00:00:00Z"},
    )
    assert bad.status_code == 422


def test_cli_backup_archives_storage(tmp_path: Path) -> None:
    sample = storage.root() / "backups" / "marker.txt"
    sample.parent.mkdir(parents=True, exist_ok=True)
    sample.write_text("ok", encoding="utf-8")

    out_dir = tmp_path / "bk"
    rc = cli.main(["backup", "--out", str(out_dir), "--skip-db"])
    assert rc == 0
    archive = out_dir / "storage.tar.gz"
    assert archive.is_file()
    with tarfile.open(archive, "r:gz") as tar:
        names = tar.getnames()
    assert any(n.endswith("backups/marker.txt") for n in names)


def test_cli_cleanup_removes_only_old_audio(db: Session) -> None:
    now = datetime.now(UTC)
    old_id = uuid7()
    fresh_id = uuid7()
    db.add_all(
        [
            SessionModel(id=old_id, status="ready", updated_at=now - timedelta(days=10)),
            SessionModel(id=fresh_id, status="ready", updated_at=now - timedelta(days=2)),
        ]
    )
    db.commit()

    old_audio = storage.session_dir(old_id) / "segments" / "0000.aac"
    old_board = storage.session_dir(old_id) / "board" / "01.jpg"
    fresh_audio = storage.session_dir(fresh_id) / "segments" / "0000.aac"
    for p in (old_audio, old_board, fresh_audio):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b"123456")

    # Dry-run silmez
    files_dry, bytes_dry = cli.cleanup_old_audio(days=7, dry_run=True, now=now)
    assert files_dry == 1
    assert bytes_dry == 6
    assert old_audio.exists()

    # Gerçek temizlik yalnızca eski sesi siler; tahta fotoğrafı ve taze ses kalır
    files, freed = cli.cleanup_old_audio(days=7, dry_run=False, now=now)
    assert files == 1
    assert freed == 6
    assert not old_audio.exists()
    assert old_board.exists()
    assert fresh_audio.exists()

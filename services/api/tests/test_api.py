"""Kimlik doğrulama, hata biçimi, dersler, oturumlar ve yüklemeler."""

from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.cli import main as cli_main
from app.ids import uuid7
from app.models import Device, Tombstone
from tests.conftest import FAKE_AUDIO, new_session, sha, upload_segment


def test_health_needs_no_auth(client: TestClient) -> None:
    r = client.get("/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_auth_errors_are_problem_json(client: TestClient) -> None:
    r = client.get("/v1/me")
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["type"].endswith("/unauthorized") and body["status"] == 401
    assert r.headers["www-authenticate"] == "Bearer"
    assert client.get("/v1/me", headers={"Authorization": "Bearer yanlis"}).status_code == 401


def test_me(client: TestClient, auth: dict[str, str]) -> None:
    body = client.get("/v1/me", headers=auth).json()
    assert body["device_name"] == "Test telefonu"
    assert body["providers"] == {"llm": "fake", "stt": "fake"}


def test_pair_cli_creates_working_token(client: TestClient, db: Session, tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    png = tmp_path / "pair.png"
    assert cli_main(["pair", "--name", "S24", "--png", str(png), "--show-token"]) == 0
    out = capsys.readouterr().out
    token = out.rsplit("Token (elle giriş için): ", 1)[1].strip()
    assert png.exists() and png.stat().st_size > 0
    device = db.scalar(select(Device).where(Device.name == "S24"))
    assert device is not None and token not in device.token_hash  # yalnızca özet saklanır
    assert client.get("/v1/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    assert cli_main(["revoke", str(device.id)]) == 0
    assert client.get("/v1/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_validation_error_shape(client: TestClient, auth: dict[str, str]) -> None:
    r = client.post("/v1/courses", headers=auth, json={"title": ""})
    assert r.status_code == 422
    assert r.json()["type"].endswith("/validation_error")
    assert r.json()["errors"][0]["loc"][-1] == "title"


def test_courses_crud(client: TestClient, auth: dict[str, str], db: Session) -> None:
    cid = str(uuid7())
    r = client.post(
        "/v1/courses", headers=auth, json={"id": cid, "title": " Fizik 1 ", "glossary": ["kütle"]}
    )
    assert r.status_code == 201 and r.json()["title"] == "Fizik 1"
    assert client.post("/v1/courses", headers=auth, json={"id": cid, "title": "Fizik 1"}).status_code == 200
    assert [c["id"] for c in client.get("/v1/courses", headers=auth).json()] == [cid]

    r = client.patch(f"/v1/courses/{cid}", headers=auth, json={"archived": True})
    assert r.json()["archived"] is True

    sid = new_session(client, auth, course_id=cid)
    assert client.delete(f"/v1/courses/{cid}", headers=auth).status_code == 409
    client.delete(f"/v1/sessions/{sid}", headers=auth)
    assert client.delete(f"/v1/courses/{cid}", headers=auth).status_code == 204
    assert client.patch(f"/v1/courses/{cid}", headers=auth, json={"title": "x"}).status_code == 404
    assert db.scalar(select(Tombstone).where(Tombstone.entity == "courses")) is not None


def test_put_session_idempotent_and_locks_after_finalize(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth, mode="lecture")
    r = client.put(f"/v1/sessions/{sid}", headers=auth, json={"title": "Ders 1"})
    assert r.status_code == 200 and r.json()["title"] == "Ders 1" and r.json()["status"] == "recording"
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 2})
    r = client.put(f"/v1/sessions/{sid}", headers=auth, json={"mode": "meeting"})
    assert r.status_code == 409
    assert client.put(f"/v1/sessions/{sid}", headers=auth, json={"title": "Yeni ad"}).status_code == 200


def test_unknown_course_rejected(client: TestClient, auth: dict[str, str]) -> None:
    r = client.put(f"/v1/sessions/{uuid7()}", headers=auth, json={"course_id": str(uuid7())})
    assert r.status_code == 422 and r.json()["type"].endswith("/course_not_found")


def test_segment_upload_idempotency(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth)
    assert upload_segment(client, auth, sid, 0).status_code == 201
    r = upload_segment(client, auth, sid, 0)
    assert r.status_code == 200 and r.json()["sha256"] == sha(FAKE_AUDIO)
    r = upload_segment(client, auth, sid, 0, FAKE_AUDIO + b"farkli")
    assert r.status_code == 409 and r.json()["type"].endswith("/segment_conflict")


def test_segment_checksum_type_and_size(client: TestClient, auth: dict[str, str], monkeypatch) -> None:  # type: ignore[no-untyped-def]
    sid = new_session(client, auth)
    r = upload_segment(client, auth, sid, 0, digest="0" * 64)
    assert r.status_code == 400 and r.json()["type"].endswith("/checksum_mismatch")
    r = upload_segment(client, auth, sid, 0, content_type="text/plain")
    assert r.status_code == 415

    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "max_segment_mb", 1)
    r = upload_segment(client, auth, sid, 1, b"\x00" * (2 * 1024 * 1024))
    assert r.status_code == 413
    # Hatalı denemeler diskte yarım dosya bırakmaz.
    from app import storage

    incoming = storage.session_dir(__import__("uuid").UUID(sid)) / "incoming"
    assert not incoming.exists() or not any(incoming.iterdir())


def _jpeg_with_exif() -> bytes:
    im = Image.new("RGB", (3000, 1500), "white")
    exif = Image.Exif()
    exif[0x010F] = "GizliKamera"  # Make
    buf = io.BytesIO()
    im.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def test_image_is_reencoded_without_exif(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth)
    iid = str(uuid7())
    r = client.put(
        f"/v1/sessions/{sid}/images/{iid}",
        headers=auth,
        files={"file": ("tahta.jpg", io.BytesIO(_jpeg_with_exif()), "image/jpeg")},
        data={"at_ms": "60000"},
    )
    assert r.status_code == 201, r.text
    from app import storage

    with Image.open(storage.session_dir(__import__("uuid").UUID(sid)) / "images" / f"{iid}.jpg") as im:
        assert max(im.size) == 2000
        assert 0x010F not in im.getexif()
    again = client.put(
        f"/v1/sessions/{sid}/images/{iid}",
        headers=auth,
        files={"file": ("tahta.jpg", io.BytesIO(_jpeg_with_exif()), "image/jpeg")},
    )
    assert again.status_code == 200

    bad = client.put(
        f"/v1/sessions/{sid}/images/{uuid7()}",
        headers=auth,
        files={"file": ("x.jpg", io.BytesIO(b"resim degil"), "image/jpeg")},
    )
    assert bad.status_code == 415


def test_notes_replace_and_bookmarks(client: TestClient, auth: dict[str, str], db: Session) -> None:
    sid = new_session(client, auth)
    n1, n2 = str(uuid7()), str(uuid7())
    r = client.put(
        f"/v1/sessions/{sid}/notes",
        headers=auth,
        json=[{"id": n1, "at_ms": 5000, "text": "vizede çıkar"}, {"id": n2, "text": "kitap s. 12"}],
    )
    assert r.status_code == 200 and [n["id"] for n in r.json()] == [n1, n2]
    seq_before = {n["id"]: n["change_seq"] for n in r.json()}

    r = client.put(
        f"/v1/sessions/{sid}/notes", headers=auth, json=[{"id": n1, "at_ms": 5000, "text": "vizede çıkar"}]
    )
    assert [n["id"] for n in r.json()] == [n1]
    assert r.json()[0]["change_seq"] == seq_before[n1]  # değişmeyen not yeniden numaralanmaz
    assert db.scalar(select(Tombstone).where(Tombstone.entity == "notes")) is not None

    too_long = client.put(f"/v1/sessions/{sid}/notes", headers=auth, json=[{"id": n1, "text": "x" * 10_001}])
    assert too_long.status_code == 422

    r = client.put(f"/v1/sessions/{sid}/bookmarks", headers=auth, json=[{"at_ms": 9000}, {"at_ms": 3000}])
    assert [b["at_ms"] for b in r.json()] == [3000, 9000]
    r = client.put(f"/v1/sessions/{sid}/bookmarks", headers=auth, json=[])
    assert r.json() == []


def test_empty_session_cannot_finalize(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth)
    r = client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    assert r.status_code == 422 and r.json()["type"].endswith("/empty_session")

"""S3: kart düzenleme, silme, yeniden yazma (README §4.2, §6.5)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ids import uuid7
from app.models import Card, UsageEvent
from tests.conftest import new_session


def _card(db: Session, sid: str, **kw: Any) -> Card:
    base: dict[str, Any] = {
        "id": uuid7(),
        "session_id": uuid.UUID(sid),
        "type": "basic",
        "front": "Yığında ekleme hangi uçtan yapılır?",
        "back": "Üstten.",
        "extra": None,
        "bloom": "remember",
        "source_ids": ["s000"],
        "status": "active",
        "origin": "ai",
    }
    card = Card(**{**base, **kw})
    db.add(card)
    db.commit()
    return card


def test_patch_bumps_version_and_conflicts(client: TestClient, auth: dict[str, str], db: Session) -> None:
    card = _card(db, new_session(client, auth))
    url = f"/v1/cards/{card.id}"

    r = client.patch(url, headers=auth, json={"back": "Üst uçtan (LIFO).", "base_version": 1})
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["back"], body["version"], body["front"]) == ("Üst uçtan (LIFO).", 2, card.front)
    seq = body["change_seq"]

    # Eski sürümle gelen ikinci düzenleme: 409 ve sunucudaki kart.
    r = client.patch(url, headers=auth, json={"front": "Başka", "base_version": 1})
    assert r.status_code == 409
    assert r.json()["current"]["version"] == 2
    assert r.json()["current"]["back"] == "Üst uçtan (LIFO)."

    # "Benimki": güncel sürümle yeniden gönderilir.
    r = client.patch(url, headers=auth, json={"front": "Başka", "base_version": 2})
    assert r.status_code == 200
    assert r.json()["version"] == 3 and r.json()["change_seq"] > seq

    # Boş ek null olur; zorunlu alan boşaltılamaz.
    r = client.patch(url, headers=auth, json={"extra": "  ", "base_version": 3})
    assert r.json()["extra"] is None
    assert client.patch(url, headers=auth, json={"front": "", "base_version": 4}).status_code == 422


def test_edit_clears_needs_review(client: TestClient, auth: dict[str, str], db: Session) -> None:
    card = _card(db, new_session(client, auth), status="needs_review")
    r = client.patch(f"/v1/cards/{card.id}", headers=auth, json={"back": "Düzelttim", "base_version": 1})
    assert r.json()["status"] == "active"
    card2 = _card(db, new_session(client, auth), status="needs_review")
    r = client.patch(f"/v1/cards/{card2.id}", headers=auth, json={"status": "active", "base_version": 1})
    assert r.json()["status"] == "active"


def test_delete_is_soft_and_idempotent(client: TestClient, auth: dict[str, str], db: Session) -> None:
    card = _card(db, new_session(client, auth))
    assert client.delete(f"/v1/cards/{card.id}", headers=auth).status_code == 204
    assert client.delete(f"/v1/cards/{card.id}", headers=auth).status_code == 204
    db.expire_all()
    stored = db.get(Card, card.id)
    assert stored is not None and stored.status == "deleted" and stored.version == 2
    r = client.patch(f"/v1/cards/{card.id}", headers=auth, json={"back": "x", "base_version": 2})
    assert r.status_code == 404
    # Silinen kart senkronda `deleted` durumuyla gider.
    sync = client.get("/v1/sync?cursor=0", headers=auth).json()
    assert any(c["id"] == str(card.id) and c["status"] == "deleted" for c in sync["cards"])
    assert client.delete(f"/v1/cards/{uuid7()}", headers=auth).status_code == 404


def test_rewrite_proposes_without_saving(client: TestClient, auth: dict[str, str], db: Session) -> None:
    card = _card(db, new_session(client, auth))
    r = client.post(f"/v1/cards/{card.id}/rewrite", headers=auth, json={"direction": "simpler"})
    assert r.status_code == 200, r.text
    assert r.json()["front"] == "Fizikte üç temel büyüklük hangileri?"
    db.expire_all()
    stored = db.get(Card, card.id)
    assert stored is not None and stored.version == 1 and stored.front == card.front
    assert db.scalar(select(UsageEvent).where(UsageEvent.session_id == card.session_id)) is not None
    bad = client.post(f"/v1/cards/{card.id}/rewrite", headers=auth, json={"direction": "other"})
    assert bad.status_code == 422


def test_rewrite_cloze_must_keep_gap(client: TestClient, auth: dict[str, str], db: Session) -> None:
    card = _card(db, new_session(client, auth), type="cloze", front="Ekleme {{c1::üstten}} yapılır.")
    r = client.post(f"/v1/cards/{card.id}/rewrite", headers=auth, json={"direction": "harder"})
    assert r.status_code == 502  # sahte yanıtta boşluk yok

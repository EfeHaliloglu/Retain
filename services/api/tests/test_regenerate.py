"""`POST /v1/sessions/{id}/regenerate` ve `regenerate` işi (Faz 2.10)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import LlmResult, M
from app.ai.providers.fake import FakeLLM
from app.models import Card, Concept, QuizItem, Tombstone
from tests.conftest import new_session, upload_segment


class SpyLLM(FakeLLM):
    def __init__(self) -> None:
        super().__init__()
        self.tasks: list[tuple[str, str]] = []

    def generate(self, *, system: str, blocks: list[str], schema: type[M], model: str) -> LlmResult[M]:
        self.tasks.append((schema.__name__, blocks[-1]))
        return super().generate(system=system, blocks=blocks, schema=schema, model=model)


def _ready_session(client: TestClient, auth: dict[str, str], run_jobs: Any) -> str:
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    assert client.get(f"/v1/sessions/{sid}/status", headers=auth).json()["status"] == "ready"
    return sid


def _ids(db: Session, model: Any, sid: str) -> set[uuid.UUID]:
    db.expire_all()
    return set(
        db.scalars(select(model.id).where(model.session_id == uuid.UUID(sid), model.status != "deleted"))
    )


def test_regenerate_requires_ready_session(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth)
    r = client.post(f"/v1/sessions/{sid}/regenerate", headers=auth, json={"target": "cards"})
    assert r.status_code == 409 and r.json()["type"].endswith("/session_busy")
    r = client.post(f"/v1/sessions/{sid}/regenerate", headers=auth, json={"target": "everything"})
    assert r.status_code == 422


def test_regenerate_cards_with_instruction(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any, ctx: Any
) -> None:
    spy = SpyLLM()
    ctx.llm = spy
    sid = _ready_session(client, auth, run_jobs)
    old = _ids(db, Card, sid)
    edited = db.get(Card, next(iter(old)))
    assert edited is not None
    edited.version = 2  # kullanıcı düzenlemiş
    db.commit()
    quiz_before = _ids(db, QuizItem, sid)
    cursor = client.get("/v1/sync?cursor=0", headers=auth).json()["cursor"]

    r = client.post(
        f"/v1/sessions/{sid}/regenerate",
        headers=auth,
        json={"target": "cards", "instruction": "Daha çok formül kartı"},
    )
    assert r.status_code == 202 and r.json()["regenerating"] == ["cards"]
    # Aynı hedef sıradayken ikinci istek yeni iş eklemez.
    assert (
        client.post(f"/v1/sessions/{sid}/regenerate", headers=auth, json={"target": "cards"}).status_code
        == 202
    )
    spy.tasks.clear()
    run_jobs()

    card_tasks = [t for name, t in spy.tasks if name == "CardsOutput"]
    assert len(card_tasks) == 1 and "Kullanıcı talimatı" in card_tasks[0] and "formül" in card_tasks[0]
    new = _ids(db, Card, sid)
    assert edited.id in new  # düzenlenen kart korunur
    assert not (old - {edited.id}) & new  # diğerleri yeniden üretildi
    assert _ids(db, QuizItem, sid) == quiz_before  # test etkilenmedi
    status = client.get(f"/v1/sessions/{sid}/status", headers=auth).json()
    assert status["status"] == "ready" and status["regenerating"] == []

    deleted = client.get(f"/v1/sync?cursor={cursor}", headers=auth).json()["deleted"]
    assert {d["id"] for d in deleted if d["entity"] == "cards"} == {str(i) for i in old - {edited.id}}


def test_regenerate_summary_replaces_concepts(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any
) -> None:
    sid = _ready_session(client, auth, run_jobs)
    db.expire_all()
    old_concepts = set(db.scalars(select(Concept.id).where(Concept.session_id == uuid.UUID(sid))))
    linked = db.scalars(
        select(Card).where(Card.session_id == uuid.UUID(sid), Card.concept_id.is_not(None))
    ).all()
    seq_before = {c.id: c.change_seq for c in linked}
    assert linked

    assert (
        client.post(f"/v1/sessions/{sid}/regenerate", headers=auth, json={"target": "summary"}).status_code
        == 202
    )
    run_jobs()
    db.expire_all()
    new_concepts = set(db.scalars(select(Concept.id).where(Concept.session_id == uuid.UUID(sid))))
    assert new_concepts and not (old_concepts & new_concepts)
    tomb = set(db.scalars(select(Tombstone.entity_id).where(Tombstone.entity == "concepts")))
    assert old_concepts <= tomb
    for cid, seq in seq_before.items():
        card = db.get(Card, cid)
        assert card is not None and card.concept_id is None and card.change_seq > seq  # telefon da görür

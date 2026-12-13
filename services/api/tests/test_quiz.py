"""S4: yanlışları karta çevir (README §4.2)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ids import uuid7
from app.models import QuizItem
from tests.conftest import new_session


def _item(sid: str, **kw: Any) -> QuizItem:
    base: dict[str, Any] = {
        "id": uuid7(),
        "session_id": uuid.UUID(sid),
        "type": "mcq",
        "prompt": "Yığında ekleme hangi uçtan yapılır?",
        "options": ["Alt", "Üst", "Orta", "Rastgele"],
        "correct_index": 1,
        "answer_text": None,
        "explanation": "Yığın LIFO çalışır; ekleme ve çıkarma üstten.",
        "source_ids": ["s003"],
        "status": "active",
    }
    return QuizItem(**{**base, **kw})


def test_mistakes_to_cards(client: TestClient, auth: dict[str, str], db: Session) -> None:
    sid = new_session(client, auth)
    mcq = _item(sid)
    tf = _item(
        sid, type="true_false", prompt="Kuyruk FIFO çalışır.", options=["Doğru", "Yanlış"], correct_index=0
    )
    cloze = _item(
        sid,
        type="cloze",
        prompt="Yığının tepesi ____ ile okunur.",
        options=None,
        correct_index=None,
        answer_text="peek",
    )
    db.add_all([mcq, tf, cloze])
    db.commit()
    ids = [str(q.id) for q in (mcq, tf, cloze)]

    r = client.post("/v1/quiz/mistakes-to-cards", headers=auth, json={"quiz_item_ids": ids})
    assert r.status_code == 200, r.text
    cards = {c["front"]: c for c in r.json()}
    assert len(cards) == 3
    assert cards[mcq.prompt]["back"] == "Üst"
    assert cards[mcq.prompt]["extra"] == mcq.explanation
    assert cards[tf.prompt]["back"].startswith("Doğru.")
    assert cards[cloze.prompt]["back"] == "peek"
    assert {c["origin"] for c in cards.values()} == {"mistake"}
    assert cards[mcq.prompt]["source_ids"] == ["s003"]

    again = client.post("/v1/quiz/mistakes-to-cards", headers=auth, json={"quiz_item_ids": ids[:1]})
    assert again.json()[0]["id"] == cards[mcq.prompt]["id"]

    synced = client.get("/v1/sync", headers=auth, params={"cursor": 0}).json()
    assert sum(1 for c in synced["cards"] if c["origin"] == "mistake") == 3


def test_mistakes_to_cards_rejects_empty(client: TestClient, auth: dict[str, str]) -> None:
    assert (
        client.post("/v1/quiz/mistakes-to-cards", headers=auth, json={"quiz_item_ids": []}).status_code == 422
    )
    unknown = client.post("/v1/quiz/mistakes-to-cards", headers=auth, json={"quiz_item_ids": [str(uuid7())]})
    assert unknown.status_code == 200 and unknown.json() == []

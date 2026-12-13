"""`POST /v1/quiz/mistakes-to-cards` (S4, README §4.2): yanlış yapılan sorulardan kart.

Yapay zekâ çağrılmaz: soru ön yüz, doğru cevap arka yüz, açıklama ek olur. Kart kimliği soru
kimliğinden türetilir (UUIDv5); aynı istek ikinci kez gelirse aynı kart döner, kopya oluşmaz.
Kart silinmişse (`deleted`) yeniden etkinleşir.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.v1.schemas import CardOut
from app.auth import DbDep, DeviceDep
from app.models import Card, QuizItem

router = APIRouter(prefix="/quiz", tags=["test"])

_NS = uuid.UUID("6f1c8a52-4e0b-4d43-9a57-3b2f0c6f6d11")
PROMPT_VERSION = "mistake.v1"


class MistakesIn(BaseModel):
    quiz_item_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


def mistake_card_id(item_id: uuid.UUID) -> uuid.UUID:
    return uuid.uuid5(_NS, str(item_id))


def card_from_item(q: QuizItem) -> tuple[str, str, str | None]:
    """(ön, arka, ek). Doğru/yanlışta arka yüz "Doğru."/"Yanlış." değil, açıklamanın kendisidir."""
    if q.type == "cloze":
        return q.prompt, q.answer_text or "", q.explanation
    answer = (
        q.options[q.correct_index] if q.options and q.correct_index is not None else (q.answer_text or "")
    )
    if q.type == "true_false":
        return q.prompt, f"{answer}. {q.explanation}", None
    return q.prompt, answer, q.explanation


@router.post("/mistakes-to-cards", response_model=list[CardOut])
def mistakes_to_cards(body: MistakesIn, db: DbDep, _device: DeviceDep) -> list[Card]:
    ids = list(dict.fromkeys(body.quiz_item_ids))
    items = db.scalars(select(QuizItem).where(QuizItem.id.in_(ids), QuizItem.status != "deleted")).all()
    out: list[Card] = []
    for q in items:
        front, back, extra = card_from_item(q)
        card = db.get(Card, mistake_card_id(q.id))
        if card is None:
            card = Card(
                id=mistake_card_id(q.id),
                session_id=q.session_id,
                concept_id=None,
                type="basic",
                front=front,
                back=back,
                extra=extra,
                bloom="remember",
                source_ids=list(q.source_ids),
                status="active",
                origin="mistake",
                prompt_version=PROMPT_VERSION,
            )
            db.add(card)
        elif card.status == "deleted":
            card.status = "active"
        out.append(card)
    db.commit()
    for c in out:
        db.refresh(c)
    return out

"""Kart düzenleme (S3, README §4.2, §6.5).

- `PATCH /v1/cards/{id}`: telefon `base_version` ile gönderir; sunucudaki sürüm farklıysa `409` ve
  gövdede `current` (sunucudaki kart). Telefon iki sürümü gösterip seçtirir; "benimki" derse
  `current.version` ile yeniden gönderir.
- `DELETE /v1/cards/{id}`: yumuşak silme (`status='deleted'`); tekrarı zararsız.
- `POST /v1/cards/{id}/rewrite`: "daha basit / daha zor" önerisi. Kaydetmez: telefon öneriyi
  gösterir, kabul edilirse normal düzenleme olarak (`PATCH`) gönderir. Böylece çevrimdışı
  düzenlemeyle aynı yoldan ve aynı çakışma denetiminden geçer.
"""

from __future__ import annotations

import logging
import re
import uuid
from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.ai import pricing
from app.ai.prompts import load_prompt
from app.ai.providers import get_llm
from app.ai.providers.base import RetryLater
from app.ai.schemas import RewriteOutput
from app.api.v1.schemas import CardOut
from app.auth import DbDep, DeviceDep
from app.config import get_settings
from app.errors import Problem
from app.models import Card, StudySession, UsageEvent
from app.worker.stages.common import load_block

log = logging.getLogger("retain.cards")
router = APIRouter(prefix="/cards", tags=["kartlar"])

REWRITE_PROMPT = "rewrite.v1"
_CONTEXT_LINES = 3  # kaynak satırının önünden ve ardından


class CardPatchIn(BaseModel):
    front: str | None = Field(default=None, min_length=1, max_length=2000)
    back: str | None = Field(default=None, min_length=1, max_length=4000)
    extra: str | None = Field(default=None, max_length=4000)
    # Yalnızca "Kontrol et" (needs_review → active) ve tersi; silme DELETE ile.
    status: Literal["active", "needs_review"] | None = None
    base_version: int = Field(ge=1)


class RewriteIn(BaseModel):
    direction: Literal["simpler", "harder"]


class RewriteProposal(BaseModel):
    front: str
    back: str
    extra: str | None


def _card_or_404(db: DbDep, card_id: uuid.UUID) -> Card:
    card = db.get(Card, card_id)
    if card is None:
        raise Problem(404, "not_found", "Kart bulunamadı")
    return card


@router.patch("/{card_id}", response_model=CardOut)
def patch_card(card_id: uuid.UUID, body: CardPatchIn, db: DbDep, _device: DeviceDep) -> Card:
    card = db.scalar(select(Card).where(Card.id == card_id).with_for_update())
    if card is None or card.status == "deleted":
        raise Problem(404, "not_found", "Kart bulunamadı")
    if card.version != body.base_version:
        current = CardOut.model_validate(card).model_dump(mode="json")
        db.rollback()
        raise Problem(
            409, "version_conflict", "Kart başka yerde değişmiş", "İki sürümden birini seç.", current=current
        )
    fields = body.model_dump(exclude_unset=True, exclude={"base_version"})
    if "extra" in fields and fields["extra"] is not None and not fields["extra"].strip():
        fields["extra"] = None
    for key, value in fields.items():
        if key in ("front", "back") and value is None:
            continue  # zorunlu alanlar boşaltılamaz
        setattr(card, key, value)
    # Kullanıcı kartın içeriğine dokunduysa "kontrol et" uyarısı düşer (kendisi kontrol etti).
    if {"front", "back"} & fields.keys() and "status" not in fields and card.status == "needs_review":
        card.status = "active"
    card.version += 1
    db.commit()
    db.refresh(card)
    return card


@router.delete("/{card_id}", status_code=204)
def delete_card(card_id: uuid.UUID, db: DbDep, _device: DeviceDep) -> Response:
    card = _card_or_404(db, card_id)
    if card.status != "deleted":
        card.status = "deleted"
        card.version += 1
        db.commit()
    return Response(status_code=204)


def _context(block_text: str, source_ids: list[str]) -> str:
    """Kartın kaynak satırları ve çevresi; bütün döküm yerine (ucuz ve odaklı)."""
    lines = block_text.splitlines()
    wanted = set(source_ids)
    pick: set[int] = set()
    for i, line in enumerate(lines):
        m = re.match(r"\[([sbn]\d+)", line)
        if m and m.group(1) in wanted:
            pick.update(range(max(0, i - _CONTEXT_LINES), min(len(lines), i + _CONTEXT_LINES + 1)))
    kept = [lines[i] for i in sorted(pick) if re.match(r"\[[sbn]\d+", lines[i])]
    return "<kaynak>\n" + "\n".join(kept) + "\n</kaynak>"


@router.post("/{card_id}/rewrite", response_model=RewriteProposal)
def rewrite_card(card_id: uuid.UUID, body: RewriteIn, db: DbDep, _device: DeviceDep) -> RewriteProposal:
    card = _card_or_404(db, card_id)
    if card.status == "deleted":
        raise Problem(404, "not_found", "Kart bulunamadı")
    settings = get_settings()
    if pricing.over_budget(db, settings.monthly_budget_usd):
        raise Problem(402, pricing.BUDGET_EXCEEDED, "Aylık AI bütçesi doldu", "Ayarlar → Maliyet.")
    session = db.get(StudySession, card.session_id)
    context = _context(load_block(db, session).text, card.source_ids) if session else ""
    how = "daha basit" if body.direction == "simpler" else "daha zor"
    task = "\n".join(
        [
            f"<gorev>Kartı {how} yaz.</gorev>",
            f"<kart tur={card.type}>",
            f"<on>{card.front}</on>",
            f"<arka>{card.back}</arka>",
            f"<ek>{card.extra or ''}</ek>",
            "</kart>",
        ]
    )
    try:
        result = get_llm().generate(
            system=load_prompt(REWRITE_PROMPT),
            blocks=[context, task],
            schema=RewriteOutput,
            model=settings.llm_model_fast,
        )
    except RetryLater as e:
        raise Problem(
            503,
            "provider_busy",
            "AI şu an yanıt vermiyor",
            "Biraz sonra tekrar dene.",
            retry_after=e.retry_after,
        ) from e
    u = result.usage
    db.add(
        UsageEvent(
            session_id=card.session_id,
            job_id=None,
            provider=u.provider,
            model=u.model,
            input_tokens=u.input_tokens + u.cache_write_tokens,
            output_tokens=u.output_tokens,
            cache_read_tokens=u.cache_read_tokens,
            audio_seconds=u.audio_seconds,
            cost_usd_estimate=round(pricing.estimate(u, pricing.load(settings.pricing_file)), 5),
        )
    )
    db.commit()
    out = result.output
    if card.type == "cloze" and "{{c1::" not in out.front:
        # Boşluk kartı boşluğunu kaybetmemeli; model kaybettiyse öneriyi reddetmek yerine uyar.
        log.warning("yeniden yazılan boşluk kartında boşluk yok: %s", card.id)
        raise Problem(502, "rewrite_invalid", "Öneri kullanılamadı", "Tekrar dene.")
    return RewriteProposal(front=out.front, back=out.back, extra=out.extra or None)

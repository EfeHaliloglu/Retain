"""`POST /v1/ask` (S11, README §5.13): bir oturuma ya da bütün derse soru.

Eşzamanlı çalışır, kuyruğa girmez. Cevap yalnızca kayıtlardan gelir; bağlamda olmayan atıf
metinden silinir. Soru ve cevap sunucuda saklanmaz (telefondaki `ask_history`); yalnızca kullanım
kaydı tutulur.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select

from app.ai import pricing
from app.ai.ask_context import SessionDigest, check_citations, course_context, session_context
from app.ai.prompts import load_prompt
from app.ai.providers import get_llm
from app.ai.providers.base import RetryLater
from app.ai.schemas import AskOutput
from app.auth import DbDep, DeviceDep
from app.config import get_settings
from app.errors import Problem
from app.models import Concept, Course, StudySession, Summary
from app.worker.stages.common import load_block

router = APIRouter(tags=["sor"])

PROMPT = "ask.v1"
NOT_FOUND = "Bu kayıtlarda geçmiyor."
COURSE_SESSION_LIMIT = 40  # en yeni oturumlar; daha eskisi bağlama girmez


class AskIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    session_id: uuid.UUID | None = None
    course_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _one_scope(self) -> AskIn:
        if (self.session_id is None) == (self.course_id is None):
            raise ValueError("session_id ya da course_id'den tam olarak biri verilmeli")
        return self


class Citation(BaseModel):
    source_id: str
    session_id: uuid.UUID
    start_ms: int | None


class AskOut(BaseModel):
    answer_md: str
    found: bool
    citations: list[Citation]


def _label(s: StudySession) -> str:
    when: datetime = s.recorded_at or s.created_at
    return f"{when:%Y-%m-%d}, {s.title or 'Oturum'}"


@router.post("/ask", response_model=AskOut)
def ask(body: AskIn, db: DbDep, _device: DeviceDep) -> AskOut:
    settings = get_settings()
    question = " ".join(body.question.split())
    if body.session_id is not None:
        s = db.get(StudySession, body.session_id)
        if s is None:
            raise Problem(404, "not_found", "Oturum bulunamadı")
        if s.status not in ("ready", "partial"):
            raise Problem(409, "session_busy", "Oturum henüz hazır değil", "İşleme bitince tekrar dene.")
        ctx = session_context(s.id, load_block(db, s))
        usage_session: uuid.UUID | None = s.id
    else:
        course = db.get(Course, body.course_id)
        if course is None:
            raise Problem(404, "not_found", "Ders bulunamadı")
        sessions = db.scalars(
            select(StudySession)
            .where(StudySession.course_id == course.id, StudySession.status.in_(("ready", "partial")))
            .order_by(func.coalesce(StudySession.recorded_at, StudySession.created_at).desc())
            .limit(COURSE_SESSION_LIMIT)
        ).all()
        if not sessions:
            return AskOut(answer_md=NOT_FOUND, found=False, citations=[])
        ids = [s.id for s in sessions]
        tldr = dict(
            db.execute(select(Summary.session_id, Summary.tldr).where(Summary.session_id.in_(ids))).all()
        )
        concepts: dict[uuid.UUID, list[tuple[str, str]]] = {}
        for c in db.scalars(
            select(Concept)
            .where(Concept.session_id.in_(ids))
            .order_by(Concept.importance.desc(), Concept.term)
        ):
            concepts.setdefault(c.session_id, []).append((c.term, c.definition))
        digests = [
            SessionDigest(s.id, _label(s), tldr.get(s.id), concepts.get(s.id, []), load_block(db, s))
            for s in reversed(sessions)  # bağlamda eskiden yeniye
        ]
        ctx = course_context(course.title, question, digests)
        usage_session = None

    if pricing.over_budget(db, settings.monthly_budget_usd):
        raise Problem(402, pricing.BUDGET_EXCEEDED, "Aylık AI bütçesi doldu", "Ayarlar → Maliyet.")
    try:
        result = get_llm().generate(
            system=load_prompt(PROMPT),
            blocks=[ctx.text, f"<soru>{question}</soru>"],
            schema=AskOutput,
            model=settings.llm_model_smart,
        )
    except RetryLater as e:
        raise Problem(
            503,
            "provider_busy",
            "AI şu an yanıt vermiyor",
            "Biraz sonra tekrar dene.",
            retry_after=e.retry_after,
        ) from e
    db.add(pricing.usage_event(result.usage, settings.pricing_file, usage_session))
    db.commit()

    answer, cited = check_citations(result.output.answer_md, ctx)
    found = result.output.found and bool(answer)
    if not found or not cited:
        # Atıfsız cevap kayda dayanmıyor demektir (§5.13): "geçmiyor"a çevrilir.
        return AskOut(answer_md=NOT_FOUND, found=False, citations=[])
    return AskOut(
        answer_md=answer,
        found=True,
        citations=[
            Citation(source_id=c.source_id, session_id=c.session_id, start_ms=c.start_ms) for c in cited
        ],
    )

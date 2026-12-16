"""`GET /v1/usage`: aylık maliyet özeti (README §4.2, §8; Maliyet ekranı S7, Faz 7.11)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.ai import pricing
from app.api.v1.schemas import UsageLine, UsageOut, UsageSessionLine, UsageStageLine
from app.auth import DbDep, DeviceDep
from app.config import get_settings
from app.errors import Problem
from app.models import Job, StudySession, Summary, UsageEvent

router = APIRouter(tags=["maliyet"])


@router.get("/usage", response_model=UsageOut)
def usage(
    db: DbDep,
    _device: DeviceDep,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", examples=["2026-12"])] = None,
) -> UsageOut:
    try:
        start, end = pricing.month_bounds(month)
    except ValueError as e:
        raise Problem(422, "invalid_month", "Ay YYYY-MM biçiminde olmalı") from e
    rows = db.execute(
        select(
            UsageEvent.provider,
            UsageEvent.model,
            func.count(),
            func.sum(UsageEvent.input_tokens),
            func.sum(UsageEvent.output_tokens),
            func.sum(UsageEvent.cache_read_tokens),
            func.sum(UsageEvent.audio_seconds),
            func.sum(UsageEvent.cost_usd_estimate),
        )
        .where(UsageEvent.created_at >= start, UsageEvent.created_at < end)
        .group_by(UsageEvent.provider, UsageEvent.model)
        .order_by(UsageEvent.provider, UsageEvent.model)
    ).all()
    lines = [
        UsageLine(
            provider=r[0],
            model=r[1],
            calls=int(r[2]),
            input_tokens=int(r[3] or 0),
            output_tokens=int(r[4] or 0),
            cache_read_tokens=int(r[5] or 0),
            audio_seconds=round(float(r[6] or 0), 1),
            cost_usd=round(float(r[7] or 0), 4),
        )
        for r in rows
    ]
    in_month = (UsageEvent.created_at >= start, UsageEvent.created_at < end)
    cost = func.sum(UsageEvent.cost_usd_estimate)
    per_session = db.execute(
        select(
            StudySession.id,
            func.coalesce(StudySession.title, Summary.title),
            StudySession.course_id,
            StudySession.mode,
            StudySession.recorded_at,
            func.count(),
            cost,
        )
        .select_from(UsageEvent)
        .join(StudySession, StudySession.id == UsageEvent.session_id)
        .outerjoin(Summary, Summary.session_id == StudySession.id)
        .where(*in_month)
        .group_by(StudySession.id, Summary.title)
        .order_by(cost.desc(), StudySession.id)
    ).all()
    by_session = [
        UsageSessionLine(
            session_id=r[0],
            title=r[1],
            course_id=r[2],
            mode=r[3],
            recorded_at=r[4],
            calls=int(r[5]),
            cost_usd=round(float(r[6] or 0), 4),
        )
        for r in per_session
    ]
    # Kuyruk dışı çağrılar (`/v1/ask`, kart yeniden yazma) iş kaydı taşımaz: `direct`.
    stage = func.coalesce(Job.kind, "direct")
    per_stage = db.execute(
        select(stage, func.count(), cost)
        .select_from(UsageEvent)
        .outerjoin(Job, Job.id == UsageEvent.job_id)
        .where(*in_month)
        .group_by(stage)
        .order_by(cost.desc(), stage)
    ).all()
    by_stage = [
        UsageStageLine(key=r[0], calls=int(r[1]), cost_usd=round(float(r[2] or 0), 4)) for r in per_stage
    ]
    sessions = db.scalar(select(func.count(func.distinct(UsageEvent.session_id))).where(*in_month))
    unattributed = db.scalar(select(cost).where(*in_month, UsageEvent.session_id.is_(None)))
    spent = round(sum(line.cost_usd for line in lines), 4)
    budget = get_settings().monthly_budget_usd
    waiting = db.scalar(
        select(func.count()).where(Job.status == "queued", Job.error == pricing.BUDGET_EXCEEDED)
    )
    return UsageOut(
        month=start.strftime("%Y-%m"),
        budget_usd=budget if budget > 0 else None,
        spent_usd=spent,
        remaining_usd=round(max(0.0, budget - spent), 4) if budget > 0 else None,
        budget_exceeded=budget > 0 and spent >= budget,
        jobs_waiting_for_budget=int(waiting or 0),
        sessions=int(sessions or 0),
        by_model=lines,
        by_session=by_session,
        by_stage=by_stage,
        unattributed_usd=round(float(unattributed or 0), 4),
    )

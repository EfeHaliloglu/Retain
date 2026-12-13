"""Maliyet tahmini ve aylık bütçe (README §5.1, §8). Fiyatlar `pricing.toml`'dan okunur."""

from __future__ import annotations

import logging
import tomllib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.providers.base import Usage
from app.models import UsageEvent

log = logging.getLogger("retain.pricing")

BUDGET_EXCEEDED = "budget_exceeded"


@dataclass(frozen=True)
class Price:
    input_per_mtok: float = 0.0
    output_per_mtok: float = 0.0
    cache_read_per_mtok: float = 0.0
    cache_write_per_mtok: float | None = None  # yoksa girdi fiyatı
    audio_per_hour: float = 0.0
    # İstem uzunluğu (girdi + önbellek okuma + yazma) eşiği aşarsa istek bütünüyle bu fiyattan
    # sayılır (Claude Haiku 5.5: 100k token üstü).
    long_prompt_tokens: int | None = None
    long: Price | None = None


def _price(vals: dict[str, object]) -> Price:
    long = vals.pop("long", None)
    threshold = vals.pop("long_prompt_tokens", None)
    return Price(
        **{k: float(v) for k, v in vals.items()},  # type: ignore[arg-type]
        long_prompt_tokens=int(threshold) if threshold is not None else None,  # type: ignore[arg-type]
        long=_price(dict(long)) if isinstance(long, dict) else None,
    )


@lru_cache
def load(path: Path) -> dict[str, Price]:
    if not path.exists():
        log.warning("fiyat dosyası yok (%s); maliyetler 0 sayılacak", path)
        return {}
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    return {name: _price(dict(vals)) for name, vals in data.get("models", {}).items()}


_warned: set[str] = set()


def estimate(usage: Usage, prices: dict[str, Price]) -> float:
    p = prices.get(usage.model)
    if p is None:
        if usage.model not in _warned:
            _warned.add(usage.model)
            log.warning("pricing.toml'da fiyat yok: %s (0 $ sayılıyor)", usage.model)
        return 0.0
    prompt = usage.input_tokens + usage.cache_read_tokens + usage.cache_write_tokens
    if p.long is not None and p.long_prompt_tokens is not None and prompt > p.long_prompt_tokens:
        p = p.long
    write = p.input_per_mtok if p.cache_write_per_mtok is None else p.cache_write_per_mtok
    # `input_tokens` önbellekten okunan ve önbelleğe yazılanları içermez (sağlayıcılar ayrı bildirir).
    return (
        usage.input_tokens * p.input_per_mtok
        + usage.output_tokens * p.output_per_mtok
        + usage.cache_read_tokens * p.cache_read_per_mtok
        + usage.cache_write_tokens * write
    ) / 1_000_000 + usage.audio_seconds / 3600 * p.audio_per_hour


def month_bounds(month: str | None = None) -> tuple[datetime, datetime]:
    """`YYYY-MM` (UTC) ayının başı ve bir sonraki ayın başı; boşsa içinde bulunulan ay."""
    if month:
        start = datetime.strptime(month, "%Y-%m").replace(tzinfo=UTC)
    else:
        start = datetime.now(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = (
        start.replace(year=start.year + 1, month=1)
        if start.month == 12
        else start.replace(month=start.month + 1)
    )
    return start, end


def month_spend(db: Session, month: str | None = None) -> float:
    start, end = month_bounds(month)
    total = db.scalar(
        select(func.coalesce(func.sum(UsageEvent.cost_usd_estimate), 0)).where(
            UsageEvent.created_at >= start, UsageEvent.created_at < end
        )
    )
    return float(total if isinstance(total, int | float | Decimal) else 0)


def over_budget(db: Session, budget_usd: float) -> bool:
    """Bütçe 0 veya negatifse sınır yoktur."""
    return budget_usd > 0 and month_spend(db) >= budget_usd


def usage_event(
    usage: Usage, pricing_file: Path, session_id: uuid.UUID | None, job_id: uuid.UUID | None = None
) -> UsageEvent:
    """Bir sağlayıcı çağrısının kullanım kaydı (iş kuyruğu dışındaki eşzamanlı çağrılar da sayılır)."""
    return UsageEvent(
        session_id=session_id,
        job_id=job_id,
        provider=usage.provider,
        model=usage.model,
        input_tokens=usage.input_tokens + usage.cache_write_tokens,  # sütun: önbellekten okunmayan
        output_tokens=usage.output_tokens,
        cache_read_tokens=usage.cache_read_tokens,
        audio_seconds=usage.audio_seconds,
        cost_usd_estimate=round(estimate(usage, load(pricing_file)), 5),
    )

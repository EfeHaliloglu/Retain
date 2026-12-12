"""Maliyet tahmini ve aylık bütçe (README §5.1, §8). Fiyatlar `pricing.toml`'dan okunur."""

from __future__ import annotations

import logging
import tomllib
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
    audio_per_hour: float = 0.0


@lru_cache
def load(path: Path) -> dict[str, Price]:
    if not path.exists():
        log.warning("fiyat dosyası yok (%s); maliyetler 0 sayılacak", path)
        return {}
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    return {
        name: Price(**{k: float(v) for k, v in vals.items()}) for name, vals in data.get("models", {}).items()
    }


_warned: set[str] = set()


def estimate(usage: Usage, prices: dict[str, Price]) -> float:
    p = prices.get(usage.model)
    if p is None:
        if usage.model not in _warned:
            _warned.add(usage.model)
            log.warning("pricing.toml'da fiyat yok: %s (0 $ sayılıyor)", usage.model)
        return 0.0
    # `input_tokens` önbellekten okunanları içermez (sağlayıcılar ayrı bildirir).
    return (
        usage.input_tokens * p.input_per_mtok
        + usage.output_tokens * p.output_per_mtok
        + usage.cache_read_tokens * p.cache_read_per_mtok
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

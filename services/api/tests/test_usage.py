"""Maliyet tahmini, aylık bütçe koruması ve `GET /v1/usage` (Faz 2.11)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import pricing
from app.ai.providers.base import Usage
from app.config import get_settings
from app.ids import uuid7
from app.models import Job, StudySession, Summary, UsageEvent
from tests.conftest import new_session, upload_segment


def test_estimate_from_pricing_file(tmp_path: Path) -> None:
    f = tmp_path / "pricing.toml"
    f.write_text(
        '[models."m"]\ninput_per_mtok = 2.0\noutput_per_mtok = 10.0\ncache_read_per_mtok = 0.1\n'
        '[models."stt"]\naudio_per_hour = 0.111\n',
        encoding="utf-8",
    )
    prices = pricing.load(f)
    u = Usage("x", "m", input_tokens=1_000_000, output_tokens=100_000, cache_read_tokens=2_000_000)
    assert pricing.estimate(u, prices) == pytest.approx(2.0 + 1.0 + 0.2)
    assert pricing.estimate(Usage("groq", "stt", audio_seconds=5400), prices) == pytest.approx(0.1665)
    assert pricing.estimate(Usage("x", "bilinmeyen", input_tokens=10**9), prices) == 0


def test_cache_write_and_long_prompt_prices() -> None:
    prices = pricing.load(get_settings().pricing_file)
    sonnet = Usage("anthropic", "claude-sonnet-5-5", input_tokens=1000, cache_write_tokens=1_000_000)
    assert pricing.estimate(sonnet, prices) == pytest.approx(2.50 + 0.002)
    short = Usage("anthropic", "claude-haiku-5-5", input_tokens=50_000, cache_read_tokens=50_000)
    assert pricing.estimate(short, prices) == pytest.approx((50_000 * 0.10 + 50_000 * 0.01) / 1e6)
    long = Usage("anthropic", "claude-haiku-5-5", input_tokens=50_000, cache_read_tokens=50_001,
                 output_tokens=1000)  # fmt: skip
    assert pricing.estimate(long, prices) == pytest.approx(
        (50_000 * 0.50 + 50_001 * 0.05 + 1000 * 2.50) / 1e6
    )


def test_repo_pricing_file_parses() -> None:
    prices = pricing.load(get_settings().pricing_file)
    assert prices["claude-sonnet-5-5"].output_per_mtok > 0
    assert prices["whisper-large-v3"].audio_per_hour > 0


def test_month_bounds() -> None:
    start, end = pricing.month_bounds("2026-12")
    assert (start, end) == (datetime(2026, 12, 1, tzinfo=UTC), datetime(2027, 1, 1, tzinfo=UTC))


def _spend(db: Session, usd: float, model: str = "claude-sonnet-5-5") -> None:
    db.add(UsageEvent(id=uuid7(), provider="anthropic", model=model, input_tokens=1, cost_usd_estimate=usd))
    db.commit()


def test_budget_guard_holds_jobs_and_resumes(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "monthly_budget_usd", 1.0)
    _spend(db, 1.5)

    sid = new_session(client, auth)
    assert upload_segment(client, auth, sid, 0).status_code == 201
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs(ignore_delay=False)

    held = db.scalars(select(Job).where(Job.session_id == sid, Job.error == pricing.BUDGET_EXCEEDED)).all()
    assert held and all(j.status == "queued" and j.attempts == 0 for j in held)
    st = client.get(f"/v1/sessions/{sid}/status", headers=auth).json()
    assert st["status"] != "ready" and st["error"] == "budget_exceeded"

    u = client.get("/v1/usage", headers=auth).json()
    assert u["budget_exceeded"] is True and u["spent_usd"] == 1.5 and u["remaining_usd"] == 0
    assert u["jobs_waiting_for_budget"] >= 1
    assert u["by_model"][0]["model"] == "claude-sonnet-5-5"

    monkeypatch.setattr(settings, "monthly_budget_usd", 5.0)  # bütçe artırıldı
    run_jobs()
    db.expire_all()
    s = db.get(StudySession, s_id := held[0].session_id)
    assert s is not None and s.status == "ready", (s_id, s and s.error)
    assert client.get(f"/v1/sessions/{sid}/status", headers=auth).json()["error"] is None


def test_zero_budget_means_no_limit(
    client: TestClient, auth: dict[str, str], db: Session, run_jobs: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "monthly_budget_usd", 0.0)
    _spend(db, 999.0)
    sid = new_session(client, auth)
    upload_segment(client, auth, sid, 0)
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 1})
    run_jobs()
    assert client.get(f"/v1/sessions/{sid}/status", headers=auth).json()["status"] == "ready"
    u = client.get("/v1/usage", headers=auth).json()
    assert u["budget_usd"] is None and u["budget_exceeded"] is False


def test_usage_month_validation(client: TestClient, auth: dict[str, str]) -> None:
    assert client.get("/v1/usage?month=2026-13", headers=auth).status_code == 422
    r = client.get("/v1/usage?month=2020-01", headers=auth).json()
    assert r["month"] == "2020-01" and r["spent_usd"] == 0 and r["by_model"] == []


def test_usage_by_session_and_stage(
    client: TestClient, auth: dict[str, str], db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Maliyet ekranı (S7, 7.11): oturum başına (pahalıdan ucuza) ve aşama başına toplam."""
    monkeypatch.setattr(get_settings(), "monthly_budget_usd", 2.0)
    a = uuid.UUID(new_session(client, auth, title="Algoritmalar 3"))
    b = uuid.UUID(new_session(client, auth))  # başlıksız: özet başlığı kullanılır
    db.add(Summary(session_id=b, title="Özetten başlık", tldr="-", prompt_version="t"))
    job = Job(id=uuid7(), session_id=a, kind="cards", status="done")
    db.add(job)
    db.flush()
    for sid, usd, jid in ((a, 0.25, job.id), (a, 0.5, None), (b, 0.1, None), (None, 0.05, None)):
        ev = UsageEvent(session_id=sid, job_id=jid, provider="a", model="m", cost_usd_estimate=usd)
        db.add(ev)
    db.commit()

    u = client.get("/v1/usage", headers=auth).json()
    assert u["spent_usd"] == 0.9 and u["remaining_usd"] == 1.1 and u["budget_exceeded"] is False
    assert u["sessions"] == 2 and u["unattributed_usd"] == 0.05
    assert [(x["session_id"], x["title"], x["calls"], x["cost_usd"]) for x in u["by_session"]] == [
        (str(a), "Algoritmalar 3", 2, 0.75),
        (str(b), "Özetten başlık", 1, 0.1),
    ]
    assert u["by_session"][0]["mode"] == "lecture"
    assert {x["key"]: x["cost_usd"] for x in u["by_stage"]} == {"direct": 0.65, "cards": 0.25}

    old = client.get("/v1/usage?month=2020-01", headers=auth).json()
    assert old["by_session"] == [] and old["by_stage"] == [] and old["unattributed_usd"] == 0


def test_usage_requires_auth(client: TestClient) -> None:
    assert client.get("/v1/usage").status_code == 401

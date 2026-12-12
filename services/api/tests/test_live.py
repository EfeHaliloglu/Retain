"""Gerçek sağlayıcılarla uçtan uca testler (Milestones 2.13). Varsayılan test koşusunda çalışmaz:

    uv run pytest -m live -s

Anahtarlar `infra/.env`'den okunur; anahtarı olmayan sağlayıcının testi atlanır. `samples/` kayıtları
yalnızca yerelde bulunur (telifli, repoya girmez). Her koşu gerçek ücret doğurabilir.
"""

from __future__ import annotations

import io
import json
import sys
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai.providers.gemini import GeminiLLM
from app.ai.providers.stt_groq import GroqSTT
from app.api.v1.schemas import SessionPackage
from app.config import REPO_ROOT, get_settings
from app.ids import uuid7
from app.worker.runner import run_until_idle
from app.worker.stages.common import StageContext, card_target
from tests.conftest import new_session, sha

pytestmark = pytest.mark.live

SAMPLE = REPO_ROOT / "samples" / "fizik1_ders1_sample_4dk.m4a"
NOTES = [
    "Temel büyüklükler: kütle, uzunluk, zaman. Diğer bütün büyüklükler bunlardan türetilir. Sınavda çıkar!",
    "Kilogram: Fransa'da vakumda saklanan platin-iridyum silindirin kütlesi.",
    "Metre: ışığın boşlukta belirli bir sürede aldığı yol olarak tanımlanır.",
    "Boyut analizi: denklemin iki tarafının boyutları (M, L, T) aynı olmalı. Önemli.",
]


def _llm(provider: str) -> Any:
    s = get_settings()
    if provider == "gemini":
        if not s.gemini_api_key:
            pytest.skip("GEMINI_API_KEY yok")
        return GeminiLLM(s.gemini_api_key)
    if not s.anthropic_api_key:
        pytest.skip("ANTHROPIC_API_KEY yok")
    from app.ai.providers.anthropic import AnthropicLLM

    return AnthropicLLM(s.anthropic_api_key)


def _models(provider: str) -> dict[str, str]:
    s = get_settings()
    if provider == "anthropic" and s.llm_model_smart.startswith("gemini"):
        return {
            "llm_model_smart": "claude-sonnet-5-5",
            "llm_model_fast": "claude-haiku-5-5",
            "llm_model_vision": "claude-sonnet-5-5",
        }
    return {}


@pytest.fixture
def live_ctx(request: pytest.FixtureRequest) -> StageContext:
    provider = request.param
    s = get_settings()
    if not s.groq_api_key:
        pytest.skip("GROQ_API_KEY yok")
    settings = s.model_copy(update={"audio_backend": "ffmpeg", "llm_provider": provider, **_models(provider)})
    return StageContext(
        settings=settings, stt=GroqSTT(s.groq_api_key, s.groq_stt_model), llm=_llm(provider), worker_id="live"
    )


def _report(pkg: SessionPackage) -> None:
    sys.path.insert(0, str(REPO_ROOT / "scripts"))
    from eval_cards import check, evaluate  # type: ignore[import-not-found]

    r = evaluate(json.loads(pkg.model_dump_json()))
    print("\n" + json.dumps(r, ensure_ascii=False, indent=1), "\nkriter ihlalleri:", check(r) or "yok")


def _run(
    db: Session, ctx: StageContext, client: TestClient, auth: dict[str, str], sid: str
) -> SessionPackage:
    run_until_idle(db, ctx, ignore_delay=False, max_jobs=200)
    r = client.get(f"/v1/sessions/{sid}", headers=auth)
    assert r.status_code == 200, r.text
    pkg = SessionPackage.model_validate(r.json())
    assert pkg.session.status == "ready", (pkg.session.status, pkg.session.error)
    _report(pkg)
    return pkg


@pytest.mark.parametrize("live_ctx", ["gemini", "anthropic"], indirect=True)
def test_live_sample_recording(
    client: TestClient, auth: dict[str, str], db: Session, live_ctx: StageContext
) -> None:
    if not SAMPLE.exists():
        pytest.skip(f"örnek kayıt yok: {SAMPLE}")
    data = SAMPLE.read_bytes()
    sid = new_session(client, auth, title="Fizik 1 canlı", source_lang="tr")
    r = client.put(
        f"/v1/sessions/{sid}/import",
        headers=auth,
        files={"file": (SAMPLE.name, io.BytesIO(data), "audio/mp4")},
        data={"sha256": sha(data)},
    )
    assert r.status_code == 200, r.text
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    pkg = _run(db, live_ctx, client, auth, sid)
    assert len(pkg.transcript) > 20 and pkg.summary is not None and pkg.summary.title
    target = card_target(pkg.session.duration_ms, 0, True)
    assert target // 2 <= len(pkg.cards) <= target * 2
    assert 6 <= len(pkg.quiz_items) <= 12
    ids = {f"s{i:03d}" for i in range(len(pkg.transcript))}
    assert all(set(c.source_ids) <= ids and c.source_ids for c in [*pkg.cards, *pkg.quiz_items])


@pytest.mark.parametrize("live_ctx", ["gemini", "anthropic"], indirect=True)
def test_live_note_only(
    client: TestClient, auth: dict[str, str], db: Session, live_ctx: StageContext
) -> None:
    sid = new_session(client, auth, title="Yalnızca not")
    client.put(
        f"/v1/sessions/{sid}/notes",
        headers=auth,
        json=[{"id": str(uuid7()), "text": t} for t in NOTES],
    )
    client.post(f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 0})
    pkg = _run(db, live_ctx, client, auth, sid)
    assert pkg.cards and pkg.quiz_items
    note_ids = {f"n{i:02d}" for i in range(1, len(NOTES) + 1)}
    assert all(set(c.source_ids) <= note_ids for c in pkg.cards)
    cited = {s for c in pkg.cards for s in c.source_ids}
    assert {"n01", "n04"} <= cited  # önem bildiren notlar karşılanmış

"""Test altyapısı.

Testler gerçek bir PostgreSQL'e karşı koşar (kuyruk `FOR UPDATE SKIP LOCKED`, kısmi benzersiz
indeks ve sequence gibi PostgreSQL'e özgü davranışlar sınanır). `TEST_DATABASE_URL` verilmişse
o kullanılır; verilmemişse `app.devdb` gömülü PostgreSQL'i başlatır. Şema her test koşusunda
Alembic ile sıfırdan kurulur, böylece migration da sınanmış olur. Ağa hiç çıkılmaz.
"""

from __future__ import annotations

import hashlib
import io
import os
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

# Ayarlar ilk import'tan önce: sahte sağlayıcılar, geçici depolama.
_TMP = Path(tempfile.mkdtemp(prefix="retain-test-"))
os.environ.update(
    {
        "APP_ENV": "test",
        "LLM_PROVIDER": "fake",
        "STT_PROVIDER": "fake",
        "AUDIO_BACKEND": "passthrough",
        "STORAGE_DIR": str(_TMP / "storage"),
        "PUBLIC_BASE_URL": "http://test.local",
        "LOG_LEVEL": "WARNING",
    }
)

import psycopg  # noqa: E402
import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from psycopg import sql  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import db as dbmod  # noqa: E402
from app.ai.providers.fake import FakeLLM, FakeSTT  # noqa: E402
from app.auth import hash_token  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.ids import new_token, uuid7  # noqa: E402
from app.models import Base, Device  # noqa: E402
from app.worker.runner import run_until_idle  # noqa: E402
from app.worker.stages.common import StageContext  # noqa: E402

API_ROOT = Path(__file__).resolve().parents[1]


def _recreate(url: str) -> None:
    admin = url.replace("postgresql+psycopg://", "postgresql://").rsplit("/", 1)[0] + "/postgres"
    name = url.rsplit("/", 1)[1]
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name)))
        conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))


@pytest.fixture(scope="session")
def db_url() -> Iterator[str]:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        from app.devdb import start

        url = start(dbname="retain_test")
    _recreate(url)
    cfg = Config(str(API_ROOT / "alembic.ini"))
    cfg.attributes["url"] = url
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")
    dbmod.configure(url)
    yield url
    dbmod.engine().dispose()


@pytest.fixture(autouse=True)
def _clean(db_url: str) -> Iterator[None]:
    yield
    tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    with dbmod.engine().begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} CASCADE"))


@pytest.fixture
def db(db_url: str) -> Iterator[Session]:
    with dbmod.session_factory()() as s:
        yield s


@pytest.fixture
def client(db_url: str) -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def token(db: Session) -> str:
    t = new_token()
    db.add(Device(id=uuid7(), name="Test telefonu", token_hash=hash_token(t)))
    db.commit()
    return t


@pytest.fixture
def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def ctx(llm: FakeLLM) -> StageContext:
    return StageContext(settings=get_settings(), stt=FakeSTT(), llm=llm, worker_id="test")


@pytest.fixture
def run_jobs(db: Session, ctx: StageContext):  # type: ignore[no-untyped-def]
    def _run(**kw: Any) -> int:
        return run_until_idle(db, ctx, **kw)

    return _run


# --------------------------------------------------------------------------- yardımcılar

FAKE_AUDIO = b"\xff\xf1\x50\x80" + b"\x00" * 2000  # içerik önemsiz; sahte STT dosyayı okumaz


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def upload_segment(
    client: TestClient,
    auth: dict[str, str],
    session_id: str,
    seq: int,
    data: bytes = FAKE_AUDIO,
    *,
    offset_ms: int | None = None,
    duration_ms: int = 30_000,
    content_type: str = "audio/aac",
    digest: str | None = None,
) -> Any:
    return client.put(
        f"/v1/sessions/{session_id}/segments/{seq}",
        headers=auth,
        files={"file": (f"{seq}.aac", io.BytesIO(data), content_type)},
        data={
            "offset_ms": str(offset_ms if offset_ms is not None else seq * duration_ms),
            "duration_ms": str(duration_ms),
            "sha256": digest or sha(data),
        },
    )


def new_session(client: TestClient, auth: dict[str, str], **body: Any) -> str:
    sid = str(uuid7())
    r = client.put(f"/v1/sessions/{sid}", headers=auth, json=body)
    assert r.status_code == 201, r.text
    return sid

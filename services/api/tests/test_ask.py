"""S11: Derse sor (README §5.13)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.ask_context import AskContext, Cited, check_citations
from app.ids import uuid7
from app.models import UsageEvent
from tests.conftest import new_session, upload_segment


def _ready_session(
    client: TestClient, auth: dict[str, str], run_jobs: Any, course_id: str | None = None
) -> str:
    sid = new_session(client, auth, course_id=course_id, source_lang="tr")
    for seq in range(2):
        assert upload_segment(client, auth, sid, seq).status_code == 201
    client.post(
        f"/v1/sessions/{sid}/finalize", headers=auth, json={"expected_segments": 2, "duration_ms": 60_000}
    )
    run_jobs()
    return sid


def test_citation_check_drops_unknown_ids() -> None:
    sid = uuid7()
    ctx = AskContext("", {"s001": Cited("s001", sid, 6000), "2:s003": Cited("2:s003", sid, None)})
    text, cited = check_citations("Kütle temel [s001][s999]. Zaman da [2:s003] [s001].", ctx)
    assert text == "Kütle temel [s001]. Zaman da [2:s003] [s001]."
    assert [c.source_id for c in cited] == ["s001", "2:s003"]


def test_ask_session(client: TestClient, auth: dict[str, str], run_jobs: Any, db: Session) -> None:
    sid = _ready_session(client, auth, run_jobs)
    r = client.post(
        "/v1/ask", headers=auth, json={"question": "Kilogram nasıl tanımlanır?", "session_id": sid}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["found"] is True
    assert "[s999]" not in body["answer_md"]  # uydurma atıf silindi
    assert body["citations"] and body["citations"][0]["session_id"] == sid
    assert body["citations"][0]["source_id"].startswith("s")
    assert isinstance(body["citations"][0]["start_ms"], int)
    assert db.scalar(
        select(func.count()).select_from(UsageEvent).where(UsageEvent.session_id == uuid.UUID(sid))
    )

    r = client.post(
        "/v1/ask", headers=auth, json={"question": "Fotosentez hangi organelde olur?", "session_id": sid}
    )
    assert r.json() == {"answer_md": "Bu kayıtlarda geçmiyor.", "found": False, "citations": []}


def test_ask_course_prefixes_ids(client: TestClient, auth: dict[str, str], run_jobs: Any) -> None:
    cid = str(uuid7())
    client.post("/v1/courses", headers=auth, json={"id": cid, "title": "Fizik 1"})
    s1 = _ready_session(client, auth, run_jobs, cid)
    s2 = _ready_session(client, auth, run_jobs, cid)
    r = client.post(
        "/v1/ask", headers=auth, json={"question": "Kilogram nasıl tanımlanır?", "course_id": cid}
    )
    assert r.status_code == 200, r.text
    c = r.json()["citations"][0]
    assert c["source_id"].split(":")[0] in ("1", "2")
    assert c["session_id"] in (s1, s2)


def test_ask_validation(client: TestClient, auth: dict[str, str]) -> None:
    sid = new_session(client, auth)
    both = {"question": "x?", "session_id": sid, "course_id": str(uuid7())}
    assert client.post("/v1/ask", headers=auth, json=both).status_code == 422
    assert client.post("/v1/ask", headers=auth, json={"question": "Neden?"}).status_code == 422
    r = client.post("/v1/ask", headers=auth, json={"question": "Neden?", "session_id": sid})
    assert r.status_code == 409  # henüz işlenmedi
    r = client.post("/v1/ask", headers=auth, json={"question": "Neden?", "session_id": str(uuid7())})
    assert r.status_code == 404

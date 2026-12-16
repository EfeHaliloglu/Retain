"""Tekrar geçmişi yedeği (S12, Faz 9.3): `GET/PUT /v1/backup/review-state`.

Yedek dosyası `STORAGE_DIR/backups/review-state.json` altında atomik olarak saklanır; böylece
sunucu yedeği (`cli backup`) bu dosyayı da kendiliğinden kapsar ve ek veritabanı göçü gerekmez.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app import storage
from app.auth import DeviceDep
from app.errors import Problem

router = APIRouter(prefix="/backup", tags=["backup"])

MAX_BACKUP_BYTES = 20 * 1024 * 1024


class ReviewStateBackupIn(BaseModel):
    schema_version: int = Field(ge=1)
    exported_at: datetime
    card_state: list[dict[str, Any]] = Field(default_factory=list)
    review_logs: list[dict[str, Any]] = Field(default_factory=list)
    quiz_attempts: list[dict[str, Any]] = Field(default_factory=list)
    schedule_slots: list[dict[str, Any]] = Field(default_factory=list)


class BackupCounts(BaseModel):
    card_state: int
    review_logs: int
    quiz_attempts: int
    schedule_slots: int


class ReviewStateBackupMeta(BaseModel):
    schema_version: int
    exported_at: datetime
    saved_at: datetime
    device_id: str
    counts: BackupCounts


class ReviewStateBackupOut(ReviewStateBackupIn):
    saved_at: datetime
    device_id: str


def _backup_path() -> Path:
    return storage.root() / "backups" / "review-state.json"


@router.put("/review-state", response_model=ReviewStateBackupMeta)
def put_review_state(
    body: ReviewStateBackupIn,
    device: DeviceDep,
) -> ReviewStateBackupMeta:
    saved_at = datetime.now(UTC)
    payload = ReviewStateBackupOut(
        **body.model_dump(),
        saved_at=saved_at,
        device_id=str(device.id),
    )
    raw = payload.model_dump_json().encode("utf-8")
    if len(raw) > MAX_BACKUP_BYTES:
        raise Problem(413, "too_large", "Yedek çok büyük", f"en fazla {MAX_BACKUP_BYTES // (1024 * 1024)} MB")

    dest = _backup_path()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".{dest.name}.{uuid.uuid4().hex}.part")
    try:
        tmp.write_bytes(raw)
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)

    return ReviewStateBackupMeta(
        schema_version=payload.schema_version,
        exported_at=payload.exported_at,
        saved_at=saved_at,
        device_id=payload.device_id,
        counts=BackupCounts(
            card_state=len(payload.card_state),
            review_logs=len(payload.review_logs),
            quiz_attempts=len(payload.quiz_attempts),
            schedule_slots=len(payload.schedule_slots),
        ),
    )


@router.get("/review-state", response_model=ReviewStateBackupOut)
def get_review_state(
    _device: DeviceDep,
) -> ReviewStateBackupOut:
    path = _backup_path()
    if not path.is_file():
        raise Problem(404, "not_found", "Yedek bulunamadı", "Bu sunucuda henüz tekrar geçmişi yedeği yok.")
    data = json.loads(path.read_text(encoding="utf-8"))
    return ReviewStateBackupOut.model_validate(data)

"""Cihaz token'ı ile kimlik doğrulama (README §4.7). Token veritabanında yalnızca sha256 özeti
olarak durur; özet sabit zamanlı karşılaştırmaya gerek bırakmaz çünkü arama özet üzerinden yapılır."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import Problem
from app.models import Device

LAST_SEEN_RESOLUTION = timedelta(minutes=5)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_device(
    db: Annotated[Session, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> Device:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise Problem(401, "unauthorized", "Kimlik doğrulanamadı", "Authorization: Bearer <token> gerekli.")
    token = authorization[7:].strip()
    device = db.scalar(select(Device).where(Device.token_hash == hash_token(token)))
    if device is None or device.revoked_at is not None:
        raise Problem(401, "unauthorized", "Kimlik doğrulanamadı", "Token geçersiz veya iptal edilmiş.")
    now = datetime.now(UTC)
    if device.last_seen_at is None or now - device.last_seen_at > LAST_SEEN_RESOLUTION:
        device.last_seen_at = now
        db.commit()
    return device


DeviceDep = Annotated[Device, Depends(current_device)]
DbDep = Annotated[Session, Depends(get_db)]

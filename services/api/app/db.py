"""Veritabanı bağlantısı ve senkron imleci (`change_seq`) güvencesi."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

# `change_seq` değerleri ile commit sırası aynı olmalı. Aksi halde düşük numaralı bir satır,
# istemci imleci daha yüksek bir değere ilerlettikten sonra görünür olur ve senkron onu hiç
# almaz. Bu yüzden `change_seq` taşıyan bir satırı yazan her işlem, numara almadan önce aynı
# işlem-ömürlü kilidi alır; yazanlar sıraya girer, okuyanlar beklemez. Tek kullanıcılı bir
# sunucuda bekleme fark edilmez.
CHANGE_SEQ_LOCK = 0x5245_5441  # "RETA"


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def configure(url: str | None = None) -> Engine:
    """Motoru (yeniden) kurar. Testler kendi veritabanı adresiyle çağırır."""
    global _engine, _factory
    if _engine is not None:
        _engine.dispose()
    _engine = create_engine(url or get_settings().database_url, pool_pre_ping=True)
    _factory = sessionmaker(_engine, expire_on_commit=False)
    return _engine


def engine() -> Engine:
    return _engine or configure()


def session_factory() -> sessionmaker[Session]:
    if _factory is None:
        configure()
    if _factory is None:  # configure() her zaman kurar; tip denetleyicisi için
        raise RuntimeError("veritabanı yapılandırılmadı")
    return _factory


def get_db() -> Iterator[Session]:
    with session_factory()() as db:
        yield db


def _has_change_seq(obj: Any) -> bool:
    return hasattr(type(obj), "change_seq")


@event.listens_for(Session, "before_flush")
def _serialize_change_seq_writers(session: Session, _ctx: Any, _instances: Any) -> None:
    if session.info.get("change_seq_locked"):
        return
    touched = [*session.new, *session.dirty, *session.deleted]
    if any(_has_change_seq(o) for o in touched):
        session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": CHANGE_SEQ_LOCK})
        session.info["change_seq_locked"] = True


@event.listens_for(Session, "after_transaction_end")
def _reset_lock_flag(session: Session, transaction: Any) -> None:
    if transaction.parent is None:
        session.info.pop("change_seq_locked", None)

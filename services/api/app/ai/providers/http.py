"""Sağlayıcı hatalarını kuyruğun anlayacağı biçime çevirir.

- 429 (kota) ve 503/529 (yoğunluk) → `RetryLater`: iş hak düşmeden bekletilir.
- 408/5xx → olduğu gibi yükselir: kuyruk geri çekilmeyle tekrar dener.
- Diğer 4xx (geçersiz istek, anahtar hatalı) → `ProviderRejected`: tekrar denemek düzeltmez.

SDK'ların hata sınıfları sürümden sürüme değiştiği için sınıfa değil HTTP koduna bakılır.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.ai.providers.base import RetryLater

DEFAULT_WAIT = {429: 60.0, 503: 30.0, 529: 30.0}


class ProviderRejected(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"{status}: {message}")
        self.status = status


def status_of(exc: BaseException) -> int | None:
    for attr in ("status_code", "code", "status"):
        v = getattr(exc, attr, None)
        if isinstance(v, int) and 100 <= v < 600:
            return v
    for attr in ("response", "raw_response"):
        r = getattr(exc, attr, None)
        v = getattr(r, "status_code", None)
        if isinstance(v, int):
            return v
    return None


def headers_of(exc: BaseException) -> Mapping[str, str]:
    for attr in ("response", "raw_response"):
        h = getattr(getattr(exc, attr, None), "headers", None)
        if h is not None:
            return h
    return {}


def retry_after(headers: Mapping[str, str], status: int) -> float:
    raw: Any = headers.get("retry-after") or headers.get("Retry-After")
    try:
        return max(1.0, float(raw))
    except (TypeError, ValueError):
        return DEFAULT_WAIT.get(status, 30.0)


def check(status: int, headers: Mapping[str, str], message: str) -> None:
    """Başarılı değilse uygun istisnayı yükseltir."""
    if status < 400:
        return
    if status in DEFAULT_WAIT:
        raise RetryLater(retry_after(headers, status), "rate_limited" if status == 429 else "overloaded")
    if status == 408 or status >= 500:
        raise ConnectionError(f"sağlayıcı hatası {status}: {message[:300]}")
    raise ProviderRejected(status, message[:500])


def translate(exc: BaseException) -> BaseException:
    """SDK istisnasını çevirir; tanınmıyorsa olduğu gibi döner."""
    status = status_of(exc)
    if status is None:
        return exc
    try:
        check(status, headers_of(exc), str(exc))
    except (RetryLater, ConnectionError, ProviderRejected) as translated:
        return translated
    return exc

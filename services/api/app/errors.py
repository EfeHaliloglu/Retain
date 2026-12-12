"""RFC 9457 `application/problem+json` hata yanıtları.

`type` alanı makinece okunacak kısa bir kod taşır (ör. `segment_conflict`); mobil uygulama
mesajı bu koda göre Türkçe gösterir. `detail` geliştirici içindir.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

PROBLEM_JSON = "application/problem+json"
TYPE_BASE = "https://retain.app/problems/"


class Problem(Exception):
    def __init__(self, status: int, code: str, title: str, detail: str | None = None, **extra: Any):
        super().__init__(title)
        self.status = status
        self.code = code
        self.title = title
        self.detail = detail
        self.extra = extra


def problem_response(
    status: int, code: str, title: str, detail: str | None = None, instance: str | None = None, **extra: Any
) -> JSONResponse:
    body: dict[str, Any] = {"type": TYPE_BASE + code, "title": title, "status": status}
    if detail:
        body["detail"] = detail
    if instance:
        body["instance"] = instance
    body.update(extra)
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
    return JSONResponse(body, status_code=status, media_type=PROBLEM_JSON, headers=headers)


_STATUS_CODES = {
    400: ("bad_request", "Geçersiz istek"),
    401: ("unauthorized", "Kimlik doğrulanamadı"),
    403: ("forbidden", "Yetki yok"),
    404: ("not_found", "Bulunamadı"),
    405: ("method_not_allowed", "Yöntem desteklenmiyor"),
    409: ("conflict", "Çakışma"),
    413: ("too_large", "Dosya çok büyük"),
    415: ("unsupported_media_type", "Desteklenmeyen dosya türü"),
}


def install(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def _problem(request: Request, exc: Problem) -> JSONResponse:
        return problem_response(
            exc.status, exc.code, exc.title, exc.detail, instance=request.url.path, **exc.extra
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code, title = _STATUS_CODES.get(exc.status_code, ("error", "Hata"))
        detail = exc.detail if isinstance(exc.detail, str) and exc.detail != title else None
        return problem_response(exc.status_code, code, title, detail, instance=request.url.path)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {"loc": [str(p) for p in e.get("loc", ())], "msg": e.get("msg", ""), "type": e.get("type", "")}
            for e in exc.errors()
        ]
        return problem_response(
            422, "validation_error", "Doğrulama hatası", instance=request.url.path, errors=errors
        )

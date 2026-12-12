"""FastAPI uygulaması: `uvicorn app.main:app`."""

from __future__ import annotations

import logging

from fastapi import FastAPI

from app import errors
from app.api.v1 import router as v1
from app.config import SERVER_VERSION, get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    app = FastAPI(
        title="Retain API",
        version=SERVER_VERSION,
        description="Retain sunucusu. Hatalar RFC 9457 `application/problem+json` biçimindedir.",
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url=None,
    )
    errors.install(app)
    app.include_router(v1)
    return app


app = create_app()

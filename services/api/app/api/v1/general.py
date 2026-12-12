from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.schemas import Health, Me
from app.auth import DeviceDep
from app.config import SERVER_VERSION, get_settings

router = APIRouter(tags=["genel"])


@router.get("/health", response_model=Health)
def health() -> Health:
    return Health(status="ok", version=SERVER_VERSION)


@router.get("/me", response_model=Me)
def me(device: DeviceDep) -> Me:
    s = get_settings()
    return Me(
        device_id=device.id,
        device_name=device.name,
        server_version=SERVER_VERSION,
        providers={"llm": s.llm_provider, "stt": s.stt_provider},
        limits={
            "max_segment_mb": s.max_segment_mb,
            "max_import_mb": s.max_import_mb,
            "max_image_mb": s.max_image_mb,
            "max_note_chars": s.max_note_chars,
            "max_session_minutes": s.max_session_minutes,
        },
    )

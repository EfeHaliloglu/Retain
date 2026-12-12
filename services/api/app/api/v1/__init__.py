from fastapi import APIRouter

from app.api.v1 import courses, general, sessions, sync, uploads, usage

router = APIRouter(prefix="/v1")
for module in (general, courses, sessions, uploads, sync, usage):
    router.include_router(module.router)

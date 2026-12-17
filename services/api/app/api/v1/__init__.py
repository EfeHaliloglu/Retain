from fastapi import APIRouter

from app.api.v1 import ask, cards, courses, general, quiz, sessions, sync, uploads, usage

router = APIRouter(prefix="/v1")
for module in (general, courses, sessions, uploads, cards, quiz, ask, sync, usage):
    router.include_router(module.router)

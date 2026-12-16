from fastapi import APIRouter

from app.api.v1 import ask, backup, cards, courses, general, quiz, sessions, sync, uploads, usage

router = APIRouter(prefix="/v1")
for module in (general, courses, sessions, uploads, cards, quiz, ask, sync, usage, backup):
    router.include_router(module.router)

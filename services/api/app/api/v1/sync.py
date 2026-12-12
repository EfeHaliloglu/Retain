"""`GET /v1/sync?cursor=`: imleçten sonra değişen her şey (README §6.5).

Bütün senkronlanan tablolar aynı global `change_seq` dizisini paylaşır. Her tablodan imleçten
büyük ilk `limit` satır alınır, hepsi birlikte sıralanır ve en küçük `limit` tanesi döner; yeni
imleç dönen son satırın numarasıdır. Böylece sayfalar arasında hiçbir satır atlanmaz. Commit
sırası ile numara sırasının aynı olduğu `app.db` içindeki kilitle güvenceye alınır.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import select

from app.api.v1 import schemas as sc
from app.auth import DbDep, DeviceDep
from app.models import SYNCED_MODELS, Tombstone

router = APIRouter(tags=["senkron"])

OUT_MODELS: dict[str, type[BaseModel]] = {
    "courses": sc.CourseOut,
    "sessions": sc.SessionOut,
    "notes": sc.NoteOut,
    "summaries": sc.SummaryOut,
    "concepts": sc.ConceptOut,
    "cards": sc.CardOut,
    "quiz_items": sc.QuizItemOut,
}


@router.get("/sync", response_model=sc.SyncOut)
def sync(
    db: DbDep,
    _device: DeviceDep,
    cursor: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=2000)] = 500,
) -> sc.SyncOut:
    candidates: list[tuple[int, str, Any]] = []
    for name, model in {**SYNCED_MODELS, "deleted": Tombstone}.items():
        col = model.change_seq  # type: ignore[attr-defined]
        rows = db.scalars(select(model).where(col > cursor).order_by(col).limit(limit + 1)).all()
        candidates.extend((r.change_seq, name, r) for r in rows)
    candidates.sort(key=lambda c: c[0])
    page, has_more = candidates[:limit], len(candidates) > limit

    out: dict[str, list[Any]] = {name: [] for name in [*OUT_MODELS, "deleted"]}
    for seq, name, row in page:
        if name == "deleted":
            out["deleted"].append(sc.Deleted(entity=row.entity, id=row.entity_id, change_seq=seq))
        else:
            out[name].append(OUT_MODELS[name].model_validate(row))
    return sc.SyncOut(cursor=page[-1][0] if page else cursor, has_more=has_more, **out)

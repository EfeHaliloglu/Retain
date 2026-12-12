from __future__ import annotations

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import select

from app.api.v1.schemas import CourseCreate, CourseOut, CoursePatch
from app.auth import DbDep, DeviceDep
from app.errors import Problem
from app.ids import uuid7
from app.models import Course, StudySession, Tombstone

router = APIRouter(prefix="/courses", tags=["dersler"])


def _get(db: DbDep, course_id: uuid.UUID) -> Course:
    c = db.get(Course, course_id)
    if c is None:
        raise Problem(404, "course_not_found", "Ders bulunamadı")
    return c


@router.get("", response_model=list[CourseOut])
def list_courses(db: DbDep, _device: DeviceDep) -> list[Course]:
    return list(db.scalars(select(Course).order_by(Course.title)))


@router.post("", response_model=CourseOut, status_code=201)
def create_course(body: CourseCreate, db: DbDep, device: DeviceDep, response: Response) -> Course:
    if body.id is not None and (existing := db.get(Course, body.id)) is not None:
        response.status_code = 200  # aynı istek tekrar geldi (ağ kesintisi sonrası); idempotent
        return existing
    c = Course(
        id=body.id or uuid7(),
        device_id=device.id,
        title=body.title.strip(),
        glyph=body.glyph,
        default_lang=body.default_lang,
        glossary=body.glossary,
        archived=False,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.patch("/{course_id}", response_model=CourseOut)
def patch_course(course_id: uuid.UUID, body: CoursePatch, db: DbDep, _device: DeviceDep) -> Course:
    c = _get(db, course_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(c, k, v.strip() if k == "title" else v)
    db.commit()
    db.refresh(c)
    return c


@router.delete("/{course_id}", status_code=204)
def delete_course(course_id: uuid.UUID, db: DbDep, _device: DeviceDep) -> Response:
    c = _get(db, course_id)
    if db.scalar(select(StudySession.id).where(StudySession.course_id == c.id).limit(1)) is not None:
        raise Problem(
            409,
            "course_not_empty",
            "Ders boş değil",
            "Önce oturumları sil ya da dersi arşivle (archived=true).",
        )
    db.delete(c)
    db.add(Tombstone(entity="courses", entity_id=c.id))
    db.commit()
    return Response(status_code=204)

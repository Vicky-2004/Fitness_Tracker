"""Shared helper functions for looking up user-owned records."""

from typing import TypeVar

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

ModelT = TypeVar("ModelT")


def get_owned_record_or_404(
    db: Session,
    model_cls: type[ModelT],
    record_id: str,
    user_id: int,
    label: str = "Record",
) -> ModelT:
    """Fetch a record by numeric ID or string documentId, enforcing user ownership."""
    cleaned_id = record_id.strip()
    if cleaned_id.isdigit():
        stmt = select(model_cls).where(
            model_cls.id == int(cleaned_id),
            model_cls.user_id == user_id,
        )
    else:
        stmt = select(model_cls).where(
            model_cls.document_id == cleaned_id,
            model_cls.user_id == user_id,
        )

    record = db.scalar(stmt)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found",
        )
    return record

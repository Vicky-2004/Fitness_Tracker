"""Shared helper functions for looking up user-owned records and validating IDs."""

from typing import TypeVar

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

ModelT = TypeVar("ModelT")

PG_INT32_MIN = 1
PG_INT32_MAX = 2_147_483_647


def is_valid_pg_int32(value: int) -> bool:
    """Return True when a positive integer fits inside PostgreSQL signed 32-bit INTEGER."""
    return PG_INT32_MIN <= value <= PG_INT32_MAX


def parse_positive_pg_int32(raw_id: str) -> int | None:
    """Parse an ASCII digit string into a valid PostgreSQL 32-bit positive integer."""
    if not (raw_id.isascii() and raw_id.isdigit()):
        return None
    parsed = int(raw_id)
    if not is_valid_pg_int32(parsed):
        return None
    return parsed


def get_owned_record_or_404(
    db: Session,
    model_cls: type[ModelT],
    record_id: str,
    user_id: int,
    label: str = "Record",
) -> ModelT:
    """Fetch a record by numeric ID or string documentId, enforcing user ownership."""
    cleaned_id = record_id.strip()
    if cleaned_id.isascii() and cleaned_id.isdigit():
        numeric_id = parse_positive_pg_int32(cleaned_id)
        if numeric_id is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"{label} not found",
            )
        stmt = select(model_cls).where(
            model_cls.id == numeric_id,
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

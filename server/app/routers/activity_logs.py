"""Activity log CRUD routes scoped to the authenticated user."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import ActivityLog, User
from app.schemas import ActivityLogCreate, ActivityLogResponse, ActivityLogUpdate
from app.utils import get_owned_record_or_404

router = APIRouter(prefix="/api/activity-logs", tags=["Activity Logs"])


@router.get("", response_model=list[ActivityLogResponse])
def list_activity_logs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityLogResponse]:
    """List all activity logs belonging to the authenticated user."""
    entries = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.user_id == current_user.id)
        .order_by(ActivityLog.created_at.asc(), ActivityLog.id.asc())
    ).all()
    return [ActivityLogResponse.from_orm_activity(entry) for entry in entries]


@router.post("", response_model=ActivityLogResponse, status_code=status.HTTP_201_CREATED)
def create_activity_log(
    payload: ActivityLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogResponse:
    """Create a new activity log entry for the authenticated user."""
    entry = ActivityLog(
        user_id=current_user.id,
        name=payload.name,
        duration=payload.duration,
        calories=payload.calories,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return ActivityLogResponse.from_orm_activity(entry)


@router.get("/{log_id}", response_model=ActivityLogResponse)
def get_activity_log(
    log_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogResponse:
    """Retrieve a single activity log by ID or documentId for the authenticated user."""
    entry = get_owned_record_or_404(db, ActivityLog, log_id, current_user.id, label="Activity log")
    return ActivityLogResponse.from_orm_activity(entry)


@router.put("/{log_id}", response_model=ActivityLogResponse)
def update_activity_log(
    log_id: str,
    payload: ActivityLogUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogResponse:
    """Update an existing activity log belonging to the authenticated user."""
    entry = get_owned_record_or_404(db, ActivityLog, log_id, current_user.id, label="Activity log")
    updates = payload.model_dump(exclude_unset=True)

    if "name" in updates and updates["name"] is not None:
        entry.name = updates["name"]
    if "duration" in updates and updates["duration"] is not None:
        entry.duration = updates["duration"]
    if "calories" in updates and updates["calories"] is not None:
        entry.calories = updates["calories"]

    db.add(entry)
    db.commit()
    db.refresh(entry)
    return ActivityLogResponse.from_orm_activity(entry)


@router.delete("/{log_id}")
def delete_activity_log(
    log_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Delete an activity log belonging to the authenticated user."""
    entry = get_owned_record_or_404(db, ActivityLog, log_id, current_user.id, label="Activity log")
    deleted_id = entry.id
    deleted_document_id = entry.document_id
    db.delete(entry)
    db.commit()
    return {"deleted": True, "id": deleted_id, "documentId": deleted_document_id}

"""Food log CRUD routes scoped to the authenticated user."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import FoodLog, User
from app.schemas import FoodLogCreate, FoodLogResponse, FoodLogUpdate
from app.utils import get_owned_record_or_404

router = APIRouter(prefix="/api/food-logs", tags=["Food Logs"])


@router.get("", response_model=list[FoodLogResponse])
def list_food_logs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FoodLogResponse]:
    """List all food logs belonging to the authenticated user."""
    entries = db.scalars(
        select(FoodLog)
        .where(FoodLog.user_id == current_user.id)
        .order_by(FoodLog.created_at.asc(), FoodLog.id.asc())
    ).all()
    return [FoodLogResponse.from_orm_food(entry) for entry in entries]


@router.post("", response_model=FoodLogResponse, status_code=status.HTTP_201_CREATED)
def create_food_log(
    payload: FoodLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodLogResponse:
    """Create a new food log entry for the authenticated user."""
    entry = FoodLog(
        user_id=current_user.id,
        name=payload.name,
        meal_type=payload.mealType,
        calories=payload.calories,
        protein=payload.protein,
        carbs=payload.carbs,
        fat=payload.fat,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return FoodLogResponse.from_orm_food(entry)


@router.get("/{log_id}", response_model=FoodLogResponse)
def get_food_log(
    log_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodLogResponse:
    """Retrieve a single food log by ID or documentId for the authenticated user."""
    entry = get_owned_record_or_404(db, FoodLog, log_id, current_user.id, label="Food log")
    return FoodLogResponse.from_orm_food(entry)


@router.put("/{log_id}", response_model=FoodLogResponse)
def update_food_log(
    log_id: str,
    payload: FoodLogUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodLogResponse:
    """Update an existing food log belonging to the authenticated user."""
    entry = get_owned_record_or_404(db, FoodLog, log_id, current_user.id, label="Food log")
    updates = payload.model_dump(exclude_unset=True)

    if "name" in updates and updates["name"] is not None:
        entry.name = updates["name"]
    if "calories" in updates and updates["calories"] is not None:
        entry.calories = updates["calories"]
    if "mealType" in updates and updates["mealType"] is not None:
        entry.meal_type = updates["mealType"]
    if "protein" in updates:
        entry.protein = updates["protein"]
    if "carbs" in updates:
        entry.carbs = updates["carbs"]
    if "fat" in updates:
        entry.fat = updates["fat"]

    db.add(entry)
    db.commit()
    db.refresh(entry)
    return FoodLogResponse.from_orm_food(entry)


@router.delete("/{log_id}")
def delete_food_log(
    log_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Delete a food log belonging to the authenticated user."""
    entry = get_owned_record_or_404(db, FoodLog, log_id, current_user.id, label="Food log")
    deleted_id = entry.id
    deleted_document_id = entry.document_id
    db.delete(entry)
    db.commit()
    return {"deleted": True, "id": deleted_id, "documentId": deleted_document_id}

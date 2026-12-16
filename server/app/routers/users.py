"""User profile routes: read current user and update profile/onboarding settings."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.schemas import UserProfileUpdate, UserResponse
from app.utils import is_valid_pg_int32

router = APIRouter(prefix="/api/users", tags=["Users"])


def _apply_profile_updates(user: User, payload: UserProfileUpdate, db: Session) -> User:
    """Apply validated profile updates to a user record and persist changes."""
    update_data = payload.model_dump(exclude_unset=True)

    if "username" in update_data and update_data["username"] is not None:
        new_username = update_data["username"]
        if new_username != user.username:
            conflict = db.scalar(select(User).where(User.username == new_username))
            if conflict is not None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Username is already taken",
                )
            user.username = new_username

    if "age" in update_data:
        user.age = update_data["age"]
    if "weight" in update_data:
        user.weight = update_data["weight"]
    if "height" in update_data:
        user.height = update_data["height"]
    if "goal" in update_data:
        user.goal = update_data["goal"]
    if "dailyCalorieIntake" in update_data:
        user.daily_calorie_intake = update_data["dailyCalorieIntake"]
    if "dailyCalorieBurn" in update_data:
        user.daily_calorie_burn = update_data["dailyCalorieBurn"]
    if "dailyProteinTarget" in update_data:
        user.daily_protein_target = update_data["dailyProteinTarget"]
    if "dailyCarbsTarget" in update_data:
        user.daily_carbs_target = update_data["dailyCarbsTarget"]
    if "dailyFatTarget" in update_data:
        user.daily_fat_target = update_data["dailyFatTarget"]

    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username is already taken",
        ) from exc
    return user


@router.get("/me", response_model=UserResponse)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.from_orm_user(current_user)


@router.put("/me", response_model=UserResponse)
def update_current_user_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update the authenticated user's profile and daily calorie targets."""
    updated = _apply_profile_updates(current_user, payload, db)
    return UserResponse.from_orm_user(updated)


@router.put("/{user_id}", response_model=UserResponse)
def update_user_profile_by_id(
    user_id: int,
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update a user's profile by ID, strictly enforcing account ownership."""
    if not is_valid_pg_int32(user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user ID",
        )
    if current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to update another user's profile",
        )
    updated = _apply_profile_updates(current_user, payload, db)
    return UserResponse.from_orm_user(updated)

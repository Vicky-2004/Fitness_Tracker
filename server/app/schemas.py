"""Pydantic request and response schemas for the FitTrack API."""

from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator

GoalType = Literal["lose", "maintain", "gain"]
MealType = Literal["breakfast", "lunch", "dinner", "snack"]


def format_utc_iso(dt: datetime) -> str:
    """Format a datetime (naive or aware) as a UTC ISO 8601 string with Z suffix."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def format_utc_date(dt: datetime) -> str:
    """Extract YYYY-MM-DD UTC date string from a datetime."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).date().isoformat()


# -------------------------
# Authentication & User
# -------------------------


class RegisterRequest(BaseModel):
    """Payload for creating a new user account."""

    username: str = Field(..., min_length=3, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=72)

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Username must be at least 3 characters long")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        return value


class LoginRequest(BaseModel):
    """Payload for logging in with email (or username identifier) and password."""

    email: Optional[str] = None
    identifier: Optional[str] = None
    password: str = Field(..., min_length=1, max_length=72)

    def get_identifier(self) -> str:
        """Return whichever login identifier was provided, normalized."""
        raw = self.identifier if self.identifier is not None else self.email
        return (raw or "").strip()


class UserResponse(BaseModel):
    """Public user profile returned to the frontend (camelCase fields)."""

    id: int
    documentId: str
    username: str
    email: str
    age: Optional[int] = None
    weight: Optional[float] = None
    height: Optional[float] = None
    goal: Optional[GoalType] = None
    dailyCalorieIntake: Optional[int] = 2000
    dailyCalorieBurn: Optional[int] = 400
    createdAt: str
    updatedAt: str

    @classmethod
    def from_orm_user(cls, user) -> "UserResponse":
        return cls(
            id=user.id,
            documentId=user.document_id,
            username=user.username,
            email=user.email,
            age=user.age,
            weight=user.weight,
            height=user.height,
            goal=user.goal,
            dailyCalorieIntake=user.daily_calorie_intake,
            dailyCalorieBurn=user.daily_calorie_burn,
            createdAt=format_utc_iso(user.created_at),
            updatedAt=format_utc_iso(user.updated_at),
        )


class AuthResponse(BaseModel):
    """Authentication response returning JWT token and user profile."""

    jwt: str
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class UserProfileUpdate(BaseModel):
    """Payload for updating onboarding metrics or user profile settings."""

    model_config = ConfigDict(extra="ignore")

    username: Optional[str] = Field(default=None, min_length=3, max_length=100)
    age: Optional[int] = Field(default=None, ge=13, le=120)
    weight: Optional[float] = Field(default=None, ge=20, le=300)
    height: Optional[float] = None
    goal: Optional[GoalType] = None
    dailyCalorieIntake: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("dailyCalorieIntake", "daily_calorie_intake"),
        ge=100,
        le=10000,
    )
    dailyCalorieBurn: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("dailyCalorieBurn", "daily_calorie_burn"),
        ge=50,
        le=5000,
    )

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Username must be at least 3 characters long")
        return cleaned

    @field_validator("height")
    @classmethod
    def validate_height(cls, value: Optional[float]) -> Optional[float]:
        # Frontend sends 0 or null when optional height is left blank.
        if value is None or value == 0:
            return None
        if value < 100 or value > 250:
            raise ValueError("Height must be between 100 and 250 cm")
        return value


# -------------------------
# Food Logs
# -------------------------


class FoodLogCreate(BaseModel):
    """Payload for creating a food log entry."""

    name: str = Field(..., min_length=1, max_length=255)
    calories: int = Field(..., ge=1, le=20000)
    mealType: MealType = Field(..., validation_alias=AliasChoices("mealType", "meal_type"))

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Food name cannot be blank")
        return cleaned

    @field_validator("mealType", mode="before")
    @classmethod
    def normalize_meal_type(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value


class FoodLogUpdate(BaseModel):
    """Payload for updating an existing food log entry."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    calories: Optional[int] = Field(default=None, ge=1, le=20000)
    mealType: Optional[MealType] = Field(
        default=None, validation_alias=AliasChoices("mealType", "meal_type")
    )

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Food name cannot be blank")
        return cleaned

    @field_validator("mealType", mode="before")
    @classmethod
    def normalize_meal_type(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value


class FoodLogResponse(BaseModel):
    """Serialized food log returned to the React frontend."""

    id: int
    documentId: str
    name: str
    mealType: MealType
    calories: int
    date: str
    createdAt: str
    updatedAt: str

    @classmethod
    def from_orm_food(cls, entry) -> "FoodLogResponse":
        return cls(
            id=entry.id,
            documentId=entry.document_id,
            name=entry.name,
            mealType=entry.meal_type,
            calories=entry.calories,
            date=format_utc_date(entry.created_at),
            createdAt=format_utc_iso(entry.created_at),
            updatedAt=format_utc_iso(entry.updated_at),
        )


# -------------------------
# Activity Logs
# -------------------------


class ActivityLogCreate(BaseModel):
    """Payload for creating an activity log entry."""

    name: str = Field(..., min_length=1, max_length=255)
    duration: int = Field(..., ge=1, le=1440)
    calories: int = Field(..., ge=0, le=10000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Activity name cannot be blank")
        return cleaned


class ActivityLogUpdate(BaseModel):
    """Payload for updating an existing activity log entry."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    duration: Optional[int] = Field(default=None, ge=1, le=1440)
    calories: Optional[int] = Field(default=None, ge=0, le=10000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Activity name cannot be blank")
        return cleaned


class ActivityLogResponse(BaseModel):
    """Serialized activity log returned to the React frontend."""

    id: int
    documentId: str
    name: str
    duration: int
    calories: int
    date: str
    createdAt: str
    updatedAt: str

    @classmethod
    def from_orm_activity(cls, entry) -> "ActivityLogResponse":
        return cls(
            id=entry.id,
            documentId=entry.document_id,
            name=entry.name,
            duration=entry.duration,
            calories=entry.calories,
            date=format_utc_date(entry.created_at),
            createdAt=format_utc_iso(entry.created_at),
            updatedAt=format_utc_iso(entry.updated_at),
        )


# -------------------------
# Food Snap (Image Analysis)
# -------------------------


class FoodAnalysisData(BaseModel):
    """Structured result returned by Gemini 2.5 Flash for a food image."""

    name: str
    calories: int


class ImageAnalysisResponse(BaseModel):
    """API response wrapper for Food Snap image analysis."""

    success: bool = True
    result: FoodAnalysisData

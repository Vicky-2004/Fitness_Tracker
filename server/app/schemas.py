"""Pydantic request and response schemas for the FitTrack API."""

from datetime import datetime, timezone
import math
from typing import Literal, Optional

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator

GoalType = Literal["lose", "maintain", "gain"]
MealType = Literal["breakfast", "lunch", "dinner", "snack"]
CoachRole = Literal["user", "assistant"]
CoachIntent = Literal["nutrition", "exercise", "progress", "general"]

_MACRO_RATIOS_BY_GOAL: dict[str, tuple[float, float, float]] = {
    "lose": (0.30, 0.40, 0.30),
    "maintain": (0.25, 0.45, 0.30),
    "gain": (0.25, 0.50, 0.25),
}


def compute_macro_targets(
    daily_calorie_intake: Optional[int], goal: Optional[str]
) -> dict[str, int]:
    """Derive daily protein, carbs, and fat gram targets from calorie target and goal."""
    calories = daily_calorie_intake if daily_calorie_intake and daily_calorie_intake > 0 else 2000
    protein_pct, carbs_pct, fat_pct = _MACRO_RATIOS_BY_GOAL.get(
        (goal or "maintain").strip().lower(), _MACRO_RATIOS_BY_GOAL["maintain"]
    )
    return {
        "protein": max(1, round((calories * protein_pct) / 4)),
        "carbs": max(1, round((calories * carbs_pct) / 4)),
        "fat": max(1, round((calories * fat_pct) / 9)),
    }


def resolve_user_macro_targets(user) -> dict[str, int]:
    """Return custom macro targets when configured, falling back to goal-based defaults."""
    defaults = compute_macro_targets(user.daily_calorie_intake, user.goal)
    return {
        "protein": user.daily_protein_target if user.daily_protein_target is not None else defaults["protein"],
        "carbs": user.daily_carbs_target if user.daily_carbs_target is not None else defaults["carbs"],
        "fat": user.daily_fat_target if user.daily_fat_target is not None else defaults["fat"],
    }


def _round_optional_macro(value: Optional[float]) -> Optional[float]:
    """Validate finite non-negative macro grams and normalize to one decimal place."""
    if value is None:
        return None
    if not math.isfinite(value):
        raise ValueError("Macro value must be a finite number")
    return round(float(value), 1)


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
    dailyProteinTarget: int = 125
    dailyCarbsTarget: int = 225
    dailyFatTarget: int = 67
    createdAt: str
    updatedAt: str

    @classmethod
    def from_orm_user(cls, user) -> "UserResponse":
        macro_targets = resolve_user_macro_targets(user)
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
            dailyProteinTarget=macro_targets["protein"],
            dailyCarbsTarget=macro_targets["carbs"],
            dailyFatTarget=macro_targets["fat"],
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
    dailyProteinTarget: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("dailyProteinTarget", "daily_protein_target"),
        ge=1,
        le=2000,
    )
    dailyCarbsTarget: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("dailyCarbsTarget", "daily_carbs_target"),
        ge=1,
        le=2000,
    )
    dailyFatTarget: Optional[int] = Field(
        default=None,
        validation_alias=AliasChoices("dailyFatTarget", "daily_fat_target"),
        ge=1,
        le=2000,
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
    protein: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)
    carbs: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)
    fat: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)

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

    @field_validator("protein", "carbs", "fat")
    @classmethod
    def normalize_macros(cls, value: Optional[float]) -> Optional[float]:
        return _round_optional_macro(value)


class FoodLogUpdate(BaseModel):
    """Payload for updating an existing food log entry."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    calories: Optional[int] = Field(default=None, ge=1, le=20000)
    mealType: Optional[MealType] = Field(
        default=None, validation_alias=AliasChoices("mealType", "meal_type")
    )
    protein: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)
    carbs: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)
    fat: Optional[float] = Field(default=None, ge=0, le=2000, allow_inf_nan=False)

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

    @field_validator("protein", "carbs", "fat")
    @classmethod
    def normalize_macros(cls, value: Optional[float]) -> Optional[float]:
        return _round_optional_macro(value)


class FoodLogResponse(BaseModel):
    """Serialized food log returned to the React frontend."""

    id: int
    documentId: str
    name: str
    mealType: MealType
    calories: int
    protein: Optional[float] = None
    carbs: Optional[float] = None
    fat: Optional[float] = None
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
            protein=round(float(entry.protein), 1) if entry.protein is not None else None,
            carbs=round(float(entry.carbs), 1) if entry.carbs is not None else None,
            fat=round(float(entry.fat), 1) if entry.fat is not None else None,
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
    """Structured nutritional result returned by Gemini 2.5 Flash for a food image."""

    name: str
    calories: int
    protein: Optional[float] = None
    carbs: Optional[float] = None
    fat: Optional[float] = None


class ImageAnalysisResponse(BaseModel):
    """API response wrapper for Food Snap image analysis."""

    success: bool = True
    result: FoodAnalysisData


# -------------------------
# AI Fitness Coach
# -------------------------


class CoachChatRequest(BaseModel):
    """Payload for sending a conversational message to the Personal Fitness Coach."""

    message: str = Field(..., min_length=1, max_length=2000)
    threadId: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("threadId", "thread_id"),
        max_length=64,
    )

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank")
        return cleaned

    @field_validator("threadId")
    @classmethod
    def clean_thread_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class CoachMessageResponse(BaseModel):
    """Serialized coaching message returned to the frontend."""

    id: int
    documentId: str
    threadId: str
    role: CoachRole
    intent: Optional[str] = None
    content: str
    createdAt: str

    @classmethod
    def from_orm_message(cls, message, thread_document_id: str) -> "CoachMessageResponse":
        return cls(
            id=message.id,
            documentId=message.document_id,
            threadId=thread_document_id,
            role=message.role,
            intent=message.intent,
            content=message.content,
            createdAt=format_utc_iso(message.created_at),
        )


class CoachThreadSummary(BaseModel):
    """Summary metadata for a user's coaching conversation thread."""

    id: int
    documentId: str
    title: str
    messageCount: int
    lastMessagePreview: Optional[str] = None
    createdAt: str
    updatedAt: str


class CoachThreadDetailResponse(BaseModel):
    """Single conversation thread with full message history."""

    thread: CoachThreadSummary
    messages: list[CoachMessageResponse]


class CoachContextSnapshot(BaseModel):
    """Sanitized snapshot of the user data used to ground coaching advice."""

    goal: Optional[str] = None
    dailyCalorieIntake: int
    dailyCalorieBurn: int
    dailyProteinTarget: int
    dailyCarbsTarget: int
    dailyFatTarget: int
    todayCaloriesIn: int
    todayCaloriesOut: int
    todayProtein: float
    todayCarbs: float
    todayFat: float
    todayActiveMinutes: int
    foodLogsCount: int
    activityLogsCount: int
    hasCompleteProfile: bool


class CoachChatResponse(BaseModel):
    """Response payload returned after a Personal Fitness Coach turn."""

    thread: CoachThreadSummary
    userMessage: CoachMessageResponse
    assistantMessage: CoachMessageResponse
    intent: CoachIntent
    contextSummary: CoachContextSnapshot


# -------------------------
# Weekly Fitness Analyst
# -------------------------


class WeeklyDayBreakdown(BaseModel):
    """Daily aggregated nutrition, macro, and activity metrics for one day."""

    date: str
    dayLabel: str
    caloriesConsumed: int
    caloriesBurned: int
    netCalories: int
    protein: float
    carbs: float
    fat: float
    activeMinutes: int
    foodEntriesCount: int
    activityEntriesCount: int
    macroEntriesCount: int


class WeeklyMetricsSummary(BaseModel):
    """Aggregated 7-day fitness, nutrition, macro, and consistency metrics."""

    startDate: str
    endDate: str
    daysAnalyzed: int
    goal: Optional[str] = None
    dailyCalorieIntakeTarget: int
    dailyCalorieBurnTarget: int
    dailyProteinTarget: int
    dailyCarbsTarget: int
    dailyFatTarget: int
    totalCaloriesConsumed: int
    totalCaloriesBurned: int
    totalActivityMinutes: int
    totalFoodEntries: int
    totalActivityEntries: int
    avgCaloriesConsumed: float
    avgCaloriesBurned: float
    avgActiveDayCaloriesBurned: float
    avgProtein: float
    avgCarbs: float
    avgFat: float
    calorieTargetPct: int
    burnTargetPct: int
    proteinTargetPct: int
    carbsTargetPct: int
    fatTargetPct: int
    daysTrackedFood: int
    daysTrackedActivity: int
    daysWithAnyLog: int
    daysWithMacroData: int
    legacyEntriesWithoutMacros: int
    consistencyScore: int
    missingLogDays: list[str]
    missingFoodDays: list[str]
    missingActivityDays: list[str]
    hasCompleteProfile: bool
    dailyBreakdown: list[WeeklyDayBreakdown]


class WeeklyInsightsData(BaseModel):
    """AI-generated weekly observations and actionable fitness recommendations."""

    summary: str
    nutritionInsights: list[str]
    activityInsights: list[str]
    progressObservations: list[str]
    recommendations: list[str]
    aiGenerated: bool = True


class WeeklyAnalysisResponse(BaseModel):
    """Response returned by the authenticated Weekly Fitness Analyst endpoint."""

    metrics: WeeklyMetricsSummary
    insights: Optional[WeeklyInsightsData] = None

"""LangGraph-based Personal Fitness Coach workflow with per-user context and thread memory."""

from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import re
import threading
from typing import Any, Optional, TypedDict

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import ActivityLog, CoachMessage, FoodLog, User
from app.schemas import CoachContextSnapshot, CoachIntent, resolve_user_macro_targets
from app.services import gemini_service
from app.utils import to_utc

_MAX_HISTORY_TURNS = 16
_MAX_CHECKPOINT_THREADS = 200

_GOAL_LABELS = {
    "lose": "Lose Weight (calorie deficit focus)",
    "maintain": "Maintain Weight (balanced intake and output)",
    "gain": "Gain Muscle (lean surplus and resistance training focus)",
}

_INTENT_PATTERNS: tuple[tuple[CoachIntent, re.Pattern[str]], ...] = (
    (
        "nutrition",
        re.compile(
            r"\b(calories?|kcal|food|foods|meal|meals|eat|eating|breakfast|lunch|dinner|snack|protein|carbs?|fat|macros?|diet|nutrition|hungry|hydration|water|recipe)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "exercise",
        re.compile(
            r"\b(workout|workouts|exercise|exercises|train|training|cardio|strength|lift|lifting|run|running|walk|walking|cycle|cycling|swim|yoga|gym|muscle|burn|routine|sets|reps|steps|hiit|stretch|recovery)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "progress",
        re.compile(
            r"\b(progress|goal|goals|bmi|weight|trend|trends|week|today|summary|status|track|target|targets|deficit|surplus|review)\b",
            re.IGNORECASE,
        ),
    ),
)

_FOCUS_GUIDANCE: dict[CoachIntent, str] = {
    "nutrition": (
        "Focus primarily on nutrition coaching: recommend practical meals, portions, protein/fiber "
        "balance, and calorie-smart adjustments grounded in their remaining daily intake budget and food logs."
    ),
    "exercise": (
        "Focus primarily on exercise coaching: recommend actionable workouts, durations, intensities, "
        "or recovery adjustments aligned with their goal, activity logs, and daily calorie burn target."
    ),
    "progress": (
        "Focus primarily on reviewing progress: evaluate today's and recent 7-day calorie intake, burn, "
        "and workout consistency against their profile goal and targets, then give concrete next steps."
    ),
    "general": (
        "Provide balanced, encouraging fitness, nutrition, and daily habit advice grounded in their "
        "profile metrics, fitness goal, and recent logged food and activity entries."
    ),
}


class CoachGraphState(TypedDict, total=False):
    """Serializable state carried across nodes in the LangGraph Coach workflow."""

    user_id: int
    thread_document_id: str
    thread_db_id: Optional[int]
    user_message: str
    history: list[dict[str, str]]
    context_snapshot: dict[str, Any]
    formatted_context: str
    intent: str
    guidance_focus: str
    reply: str
    checkpoint_turns: list[dict[str, str]]


@dataclass(slots=True)
class CoachTurnResult:
    """Structured output returned by a completed Personal Fitness Coach turn."""

    reply: str
    intent: CoachIntent
    context_snapshot: CoachContextSnapshot


def _classify_intent(message: str) -> CoachIntent:
    """Classify the coaching focus using keyword match frequency across topics."""
    best_intent: CoachIntent = "general"
    best_score = 0
    for intent_key, pattern in _INTENT_PATTERNS:
        score = len(pattern.findall(message))
        if score > best_score:
            best_score = score
            best_intent = intent_key
    return best_intent


def build_checkpoint_thread_id(user_id: int, thread_document_id: str) -> str:
    """Construct a strict user-namespaced thread identifier for LangGraph memory."""
    return f"user:{user_id}:{thread_document_id}"


def _load_fitness_context(db: Session, user_id: int) -> tuple[CoachContextSnapshot, str]:
    """Load strictly user-owned profile metrics, goals, food logs, and activity logs."""
    user = db.get(User, user_id)
    if user is None:
        raise ValueError("Authenticated user could not be found")

    today_date = datetime.now(timezone.utc).date()
    seven_days_ago = today_date - timedelta(days=6)

    food_logs_count = int(
        db.scalar(select(func.count(FoodLog.id)).where(FoodLog.user_id == user_id)) or 0
    )
    activity_logs_count = int(
        db.scalar(select(func.count(ActivityLog.id)).where(ActivityLog.user_id == user_id)) or 0
    )

    recent_foods = list(
        db.scalars(
            select(FoodLog)
            .where(FoodLog.user_id == user_id)
            .order_by(FoodLog.created_at.desc(), FoodLog.id.desc())
            .limit(100)
        ).all()
    )
    recent_activities = list(
        db.scalars(
            select(ActivityLog)
            .where(ActivityLog.user_id == user_id)
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
            .limit(100)
        ).all()
    )

    today_foods = [f for f in recent_foods if to_utc(f.created_at).date() == today_date]
    today_activities = [a for a in recent_activities if to_utc(a.created_at).date() == today_date]
    week_foods = [f for f in recent_foods if to_utc(f.created_at).date() >= seven_days_ago]
    week_activities = [a for a in recent_activities if to_utc(a.created_at).date() >= seven_days_ago]

    today_calories_in = sum(f.calories for f in today_foods)
    today_calories_out = sum(a.calories for a in today_activities)
    today_active_minutes = sum(a.duration for a in today_activities)

    intake_target = user.daily_calorie_intake or 2000
    burn_target = user.daily_calorie_burn or 400
    macro_targets = resolve_user_macro_targets(user)
    protein_target = macro_targets["protein"]
    carbs_target = macro_targets["carbs"]
    fat_target = macro_targets["fat"]

    today_protein = round(sum((f.protein or 0.0) for f in today_foods), 1)
    today_carbs = round(sum((f.carbs or 0.0) for f in today_foods), 1)
    today_fat = round(sum((f.fat or 0.0) for f in today_foods), 1)
    entries_without_macros = sum(
        1 for f in today_foods if f.protein is None and f.carbs is None and f.fat is None
    )

    remaining_intake = intake_target - today_calories_in
    has_complete_profile = bool(user.age and user.weight and user.goal)

    bmi_text = "Not available (missing weight or height)"
    if user.weight and user.height and user.height > 0:
        bmi_val = user.weight / ((user.height / 100.0) ** 2)
        bmi_text = f"{bmi_val:.1f}"

    def _format_food_entry(entry: FoodLog, *, include_date: bool = False) -> str:
        prefix = f"{to_utc(entry.created_at).date().isoformat()}: " if include_date else ""
        if entry.protein is None and entry.carbs is None and entry.fat is None:
            macro_text = "macros not recorded"
        else:
            parts = []
            if entry.protein is not None:
                parts.append(f"P: {round(entry.protein, 1):g}g")
            if entry.carbs is not None:
                parts.append(f"C: {round(entry.carbs, 1):g}g")
            if entry.fat is not None:
                parts.append(f"F: {round(entry.fat, 1):g}g")
            macro_text = ", ".join(parts)
        return f"- {prefix}{entry.name} ({entry.meal_type}, {entry.calories} kcal | {macro_text})"

    goal_text = _GOAL_LABELS.get(user.goal or "", "Not set yet")
    today_food_lines = [_format_food_entry(f) for f in today_foods[:8]]
    today_activity_lines = [
        f"- {a.name} ({a.duration} min, {a.calories} kcal burned)"
        for a in today_activities[:8]
    ]
    prior_food_lines = [
        _format_food_entry(f, include_date=True)
        for f in week_foods[:6]
        if to_utc(f.created_at).date() != today_date
    ]
    prior_activity_lines = [
        f"- {to_utc(a.created_at).date().isoformat()}: {a.name} ({a.duration} min, {a.calories} kcal)"
        for a in week_activities[:6]
        if to_utc(a.created_at).date() != today_date
    ]

    week_food_cals = sum(f.calories for f in week_foods)
    week_burn_cals = sum(a.calories for a in week_activities)
    week_active_mins = sum(a.duration for a in week_activities)
    macro_note = (
        f" ({entries_without_macros} logged meal(s) today do not include macro breakdown)"
        if entries_without_macros > 0
        else ""
    )

    sections = [
        "USER PROFILE & TARGETS:",
        f"- Username: {user.username}",
        f"- Age: {user.age if user.age is not None else 'Not set'}",
        f"- Weight: {f'{user.weight} kg' if user.weight is not None else 'Not set'}",
        f"- Height: {f'{user.height} cm' if user.height is not None else 'Not set'}",
        f"- Estimated BMI: {bmi_text}",
        f"- Fitness Goal: {goal_text}",
        f"- Daily Calorie Intake Target: {intake_target} kcal",
        f"- Daily Calorie Burn Target: {burn_target} kcal",
        f"- Daily Macro Targets: Protein {protein_target}g | Carbs {carbs_target}g | Fat {fat_target}g",
        "",
        f"TODAY'S SUMMARY ({today_date.isoformat()} UTC):",
        f"- Calories Consumed Today: {today_calories_in} kcal ({len(today_foods)} meal entries)",
        (
            f"- Remaining Calorie Intake Budget: {remaining_intake} kcal"
            if remaining_intake >= 0
            else f"- Over Daily Calorie Target By: {abs(remaining_intake)} kcal"
        ),
        (
            f"- Macros Consumed Today: Protein {today_protein:g}g / {protein_target}g | "
            f"Carbs {today_carbs:g}g / {carbs_target}g | Fat {today_fat:g}g / {fat_target}g{macro_note}"
        ),
        f"- Calories Burned Today: {today_calories_out} kcal ({today_active_minutes} active min across {len(today_activities)} workouts)",
        f"- Net Calories Today (intake - burned): {today_calories_in - today_calories_out} kcal",
        "",
        "TODAY'S LOGGED MEALS:",
        *(today_food_lines if today_food_lines else ["- None logged yet today."]),
        "",
        "TODAY'S LOGGED ACTIVITIES:",
        *(today_activity_lines if today_activity_lines else ["- None logged yet today."]),
        "",
        "LAST 7 DAYS OVERVIEW:",
        f"- Total Food Entries (7d): {len(week_foods)} ({week_food_cals} kcal total) | Lifetime entries: {food_logs_count}",
        f"- Total Activities (7d): {len(week_activities)} ({week_active_mins} min, {week_burn_cals} kcal burned) | Lifetime entries: {activity_logs_count}",
    ]

    if prior_food_lines:
        sections.extend(["- Recent Earlier Meals:", *prior_food_lines])
    if prior_activity_lines:
        sections.extend(["- Recent Earlier Workouts:", *prior_activity_lines])

    snapshot = CoachContextSnapshot(
        goal=user.goal,
        dailyCalorieIntake=intake_target,
        dailyCalorieBurn=burn_target,
        dailyProteinTarget=protein_target,
        dailyCarbsTarget=carbs_target,
        dailyFatTarget=fat_target,
        todayCaloriesIn=today_calories_in,
        todayCaloriesOut=today_calories_out,
        todayProtein=today_protein,
        todayCarbs=today_carbs,
        todayFat=today_fat,
        todayActiveMinutes=today_active_minutes,
        foodLogsCount=food_logs_count,
        activityLogsCount=activity_logs_count,
        hasCompleteProfile=has_complete_profile,
    )
    return snapshot, "\n".join(sections)


def _load_user_context_node(state: CoachGraphState, config: RunnableConfig) -> dict[str, Any]:
    """LangGraph node 1: load authenticated user context and isolated thread history."""
    configurable = config.get("configurable", {})
    db: Session | None = configurable.get("db")
    if db is None:
        raise RuntimeError("Database session missing in coach workflow config")

    user_id = state["user_id"]
    snapshot, formatted_context = _load_fitness_context(db, user_id)

    history: list[dict[str, str]] = []
    thread_db_id = state.get("thread_db_id")
    if thread_db_id is not None:
        prior_messages = list(
            db.scalars(
                select(CoachMessage)
                .where(
                    CoachMessage.thread_id == thread_db_id,
                    CoachMessage.user_id == user_id,
                )
                .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
                .limit(_MAX_HISTORY_TURNS)
            ).all()
        )
        history = [
            {"role": msg.role, "content": msg.content}
            for msg in reversed(prior_messages)
        ]

    return {
        "context_snapshot": snapshot.model_dump(),
        "formatted_context": formatted_context,
        "history": history,
    }


def _classify_intent_node(state: CoachGraphState) -> dict[str, Any]:
    """LangGraph node 2: classify the user's coaching intent for conditional routing."""
    return {"intent": _classify_intent(state["user_message"])}


def _route_by_intent(state: CoachGraphState) -> str:
    """Conditional edge router selecting the specialized coaching focus node."""
    intent = state.get("intent", "general")
    if intent in _FOCUS_GUIDANCE:
        return intent
    return "general"


def _make_focus_node(intent_key: CoachIntent):
    """Create a topic-focused prompt-conditioning node from the guidance table."""
    guidance = _FOCUS_GUIDANCE[intent_key]

    def _focus_node(_state: CoachGraphState) -> dict[str, Any]:
        return {"intent": intent_key, "guidance_focus": guidance}

    return _focus_node


def _generate_response_node(state: CoachGraphState) -> dict[str, Any]:
    """LangGraph node 4: synthesize grounded coaching reply with Gemini."""
    guidance_focus = state.get("guidance_focus") or _FOCUS_GUIDANCE["general"]
    formatted_context = state["formatted_context"]
    user_message = state["user_message"]
    history = state.get("history") or []

    system_instruction = (
        "You are FitTrack's Personal Fitness Coach—an encouraging, practical, evidence-based "
        "fitness, exercise, and nutrition coach.\n\n"
        "COACHING RULES:\n"
        "1. Ground every recommendation in the user's real profile metrics, fitness goal, calorie targets, "
        "and logged food/activity data below. Cite their actual numbers when relevant.\n"
        "2. NEVER invent meals, workouts, weights, or numbers that do not appear in the user's data. "
        "If logs or profile fields are empty, acknowledge that clearly and offer helpful starter guidance.\n"
        "3. Keep responses concise, structured with short bullets when listing meal or workout ideas, "
        "and immediately actionable.\n"
        "4. Stay within fitness, nutrition, recovery, and habit coaching. Do not diagnose medical "
        "conditions; suggest consulting a qualified healthcare professional for injuries or medical issues.\n"
        f"5. TOPIC FOCUS: {guidance_focus}\n\n"
        f"{formatted_context}"
    )

    conversation = [*history, {"role": "user", "content": user_message}]
    reply = gemini_service.generate_coach_reply(
        system_instruction=system_instruction,
        conversation_messages=conversation,
    )

    updated_turns = [
        *conversation,
        {"role": "assistant", "content": reply},
    ][-(_MAX_HISTORY_TURNS + 2) :]

    return {"reply": reply, "checkpoint_turns": updated_turns}


_checkpointer_lock = threading.Lock()
coach_checkpointer = InMemorySaver()
_recent_checkpoint_threads: deque[str] = deque()


def _track_checkpoint_thread(scoped_thread_id: str) -> None:
    """Keep checkpointer RAM bounded on Render Free by evicting oldest inactive threads."""
    with _checkpointer_lock:
        if scoped_thread_id in _recent_checkpoint_threads:
            _recent_checkpoint_threads.remove(scoped_thread_id)
        _recent_checkpoint_threads.append(scoped_thread_id)
        while len(_recent_checkpoint_threads) > _MAX_CHECKPOINT_THREADS:
            oldest = _recent_checkpoint_threads.popleft()
            coach_checkpointer.delete_thread(oldest)


def delete_coach_checkpoint_thread(user_id: int, thread_document_id: str) -> None:
    """Remove a deleted conversation thread from LangGraph's in-memory checkpointer."""
    scoped_thread_id = build_checkpoint_thread_id(user_id, thread_document_id)
    with _checkpointer_lock:
        try:
            _recent_checkpoint_threads.remove(scoped_thread_id)
        except ValueError:
            pass
        coach_checkpointer.delete_thread(scoped_thread_id)


def reset_coach_checkpointer() -> None:
    """Clear all in-memory LangGraph checkpoints (for automated tests)."""
    with _checkpointer_lock:
        while _recent_checkpoint_threads:
            thread_key = _recent_checkpoint_threads.popleft()
            coach_checkpointer.delete_thread(thread_key)


def _compile_coach_graph():
    """Build and compile the multi-step LangGraph Personal Fitness Coach workflow."""
    graph = StateGraph(CoachGraphState)
    graph.add_node("load_context", _load_user_context_node)
    graph.add_node("classify_intent", _classify_intent_node)
    graph.add_node("focus_nutrition", _make_focus_node("nutrition"))
    graph.add_node("focus_exercise", _make_focus_node("exercise"))
    graph.add_node("focus_progress", _make_focus_node("progress"))
    graph.add_node("focus_general", _make_focus_node("general"))
    graph.add_node("generate_response", _generate_response_node)

    graph.add_edge(START, "load_context")
    graph.add_edge("load_context", "classify_intent")
    graph.add_conditional_edges(
        "classify_intent",
        _route_by_intent,
        {
            "nutrition": "focus_nutrition",
            "exercise": "focus_exercise",
            "progress": "focus_progress",
            "general": "focus_general",
        },
    )
    graph.add_edge("focus_nutrition", "generate_response")
    graph.add_edge("focus_exercise", "generate_response")
    graph.add_edge("focus_progress", "generate_response")
    graph.add_edge("focus_general", "generate_response")
    graph.add_edge("generate_response", END)

    return graph.compile(checkpointer=coach_checkpointer)


coach_graph = _compile_coach_graph()


def run_coach_turn(
    *,
    db: Session,
    user_id: int,
    thread_document_id: str,
    thread_db_id: Optional[int],
    user_message: str,
) -> CoachTurnResult:
    """Execute one user turn through the compiled LangGraph Personal Fitness Coach workflow."""
    scoped_thread_id = build_checkpoint_thread_id(user_id, thread_document_id)
    _track_checkpoint_thread(scoped_thread_id)

    final_state = coach_graph.invoke(
        {
            "user_id": user_id,
            "thread_document_id": thread_document_id,
            "thread_db_id": thread_db_id,
            "user_message": user_message,
        },
        config={
            "configurable": {
                "thread_id": scoped_thread_id,
                "db": db,
            }
        },
    )

    intent_value = final_state.get("intent", "general")
    if intent_value not in _FOCUS_GUIDANCE:
        intent_value = "general"

    snapshot = CoachContextSnapshot(**final_state["context_snapshot"])
    return CoachTurnResult(
        reply=final_state["reply"],
        intent=intent_value,
        context_snapshot=snapshot,
    )

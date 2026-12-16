"""Weekly Fitness Analyst service computing 7-day nutrition/activity trends and Gemini insights."""

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ActivityLog, FoodLog, User
from app.schemas import (
    WeeklyAnalysisResponse,
    WeeklyDayBreakdown,
    WeeklyInsightsData,
    WeeklyMetricsSummary,
    resolve_user_macro_targets,
)
from app.services import gemini_service
from app.utils import to_utc

_MAX_WEEKLY_ROWS = 500

_GOAL_DESCRIPTIONS = {
    "lose": "Lose Weight (calorie deficit)",
    "maintain": "Maintain Weight (calorie balance)",
    "gain": "Gain Muscle (lean calorie surplus)",
}


@dataclass(slots=True)
class _DayAccumulator:
    """Mutable per-day counters used while aggregating weekly logs."""

    calories_consumed: int = 0
    calories_burned: int = 0
    protein: float = 0.0
    carbs: float = 0.0
    fat: float = 0.0
    active_minutes: int = 0
    food_entries_count: int = 0
    activity_entries_count: int = 0
    macro_entries_count: int = 0
    food_items: list[str] = field(default_factory=list)
    activity_items: list[str] = field(default_factory=list)


def _pct(actual: float, target: int) -> int:
    """Compute integer percentage safely without division by zero."""
    if target <= 0:
        return 0
    return round((actual / target) * 100)


def compute_weekly_metrics(
    db: Session,
    user: User,
    *,
    days: int = 7,
    reference_date: Optional[date] = None,
) -> WeeklyMetricsSummary:
    """Aggregate authenticated user's food, macro, and activity logs over a rolling date window."""
    end_date = reference_date or datetime.now(timezone.utc).date()
    start_date = end_date - timedelta(days=days - 1)

    # Query with a 1-day buffer around window bounds for SQLite/PostgreSQL timezone safety,
    # then bucket strictly in Python by normalized UTC date.
    query_start = datetime(start_date.year, start_date.month, start_date.day, tzinfo=timezone.utc) - timedelta(days=1)
    query_end = datetime(end_date.year, end_date.month, end_date.day, tzinfo=timezone.utc) + timedelta(days=2)

    food_rows = list(
        db.scalars(
            select(FoodLog)
            .where(
                FoodLog.user_id == user.id,
                FoodLog.created_at >= query_start,
                FoodLog.created_at < query_end,
            )
            .order_by(FoodLog.created_at.asc(), FoodLog.id.asc())
            .limit(_MAX_WEEKLY_ROWS)
        ).all()
    )
    activity_rows = list(
        db.scalars(
            select(ActivityLog)
            .where(
                ActivityLog.user_id == user.id,
                ActivityLog.created_at >= query_start,
                ActivityLog.created_at < query_end,
            )
            .order_by(ActivityLog.created_at.asc(), ActivityLog.id.asc())
            .limit(_MAX_WEEKLY_ROWS)
        ).all()
    )

    ordered_dates = [start_date + timedelta(days=offset) for offset in range(days)]
    buckets: dict[date, _DayAccumulator] = {day: _DayAccumulator() for day in ordered_dates}

    legacy_entries_without_macros = 0

    for entry in food_rows:
        entry_date = to_utc(entry.created_at).date()
        acc = buckets.get(entry_date)
        if acc is None:
            continue
        acc.calories_consumed += entry.calories
        acc.food_entries_count += 1

        has_macro = (
            entry.protein is not None or entry.carbs is not None or entry.fat is not None
        )
        if has_macro:
            acc.macro_entries_count += 1
            acc.protein += float(entry.protein or 0.0)
            acc.carbs += float(entry.carbs or 0.0)
            acc.fat += float(entry.fat or 0.0)
        else:
            legacy_entries_without_macros += 1

    for entry in activity_rows:
        entry_date = to_utc(entry.created_at).date()
        acc = buckets.get(entry_date)
        if acc is None:
            continue
        acc.calories_burned += entry.calories
        acc.active_minutes += entry.duration
        acc.activity_entries_count += 1

    breakdown: list[WeeklyDayBreakdown] = []
    missing_log_days: list[str] = []
    missing_food_days: list[str] = []
    missing_activity_days: list[str] = []

    total_calories_in = 0
    total_calories_out = 0
    total_active_minutes = 0
    total_food_entries = 0
    total_activity_entries = 0
    total_protein = 0.0
    total_carbs = 0.0
    total_fat = 0.0

    days_tracked_food = 0
    days_tracked_activity = 0
    days_with_any_log = 0
    days_with_macro_data = 0

    for day in ordered_dates:
        acc = buckets[day]
        iso_date = day.isoformat()

        total_calories_in += acc.calories_consumed
        total_calories_out += acc.calories_burned
        total_active_minutes += acc.active_minutes
        total_food_entries += acc.food_entries_count
        total_activity_entries += acc.activity_entries_count
        total_protein += acc.protein
        total_carbs += acc.carbs
        total_fat += acc.fat

        if acc.food_entries_count > 0:
            days_tracked_food += 1
        else:
            missing_food_days.append(iso_date)

        if acc.activity_entries_count > 0:
            days_tracked_activity += 1
        else:
            missing_activity_days.append(iso_date)

        if acc.food_entries_count > 0 or acc.activity_entries_count > 0:
            days_with_any_log += 1
        else:
            missing_log_days.append(iso_date)

        if acc.macro_entries_count > 0:
            days_with_macro_data += 1

        breakdown.append(
            WeeklyDayBreakdown(
                date=iso_date,
                dayLabel=day.strftime("%a"),
                caloriesConsumed=acc.calories_consumed,
                caloriesBurned=acc.calories_burned,
                netCalories=acc.calories_consumed - acc.calories_burned,
                protein=round(acc.protein, 1),
                carbs=round(acc.carbs, 1),
                fat=round(acc.fat, 1),
                activeMinutes=acc.active_minutes,
                foodEntriesCount=acc.food_entries_count,
                activityEntriesCount=acc.activity_entries_count,
                macroEntriesCount=acc.macro_entries_count,
            )
        )

    intake_target = user.daily_calorie_intake or 2000
    burn_target = user.daily_calorie_burn or 400
    macro_targets = resolve_user_macro_targets(user)
    protein_target = macro_targets["protein"]
    carbs_target = macro_targets["carbs"]
    fat_target = macro_targets["fat"]

    avg_calories_in = (
        round(total_calories_in / days_tracked_food, 1) if days_tracked_food > 0 else 0.0
    )
    avg_calories_burn = round(total_calories_out / days, 1)
    avg_active_day_burn = (
        round(total_calories_out / days_tracked_activity, 1)
        if days_tracked_activity > 0
        else 0.0
    )

    avg_protein = round(total_protein / days_with_macro_data, 1) if days_with_macro_data > 0 else 0.0
    avg_carbs = round(total_carbs / days_with_macro_data, 1) if days_with_macro_data > 0 else 0.0
    avg_fat = round(total_fat / days_with_macro_data, 1) if days_with_macro_data > 0 else 0.0

    has_complete_profile = bool(user.age and user.weight and user.goal)
    consistency_score = round((days_with_any_log / days) * 100)

    return WeeklyMetricsSummary(
        startDate=start_date.isoformat(),
        endDate=end_date.isoformat(),
        daysAnalyzed=days,
        goal=user.goal,
        dailyCalorieIntakeTarget=intake_target,
        dailyCalorieBurnTarget=burn_target,
        dailyProteinTarget=protein_target,
        dailyCarbsTarget=carbs_target,
        dailyFatTarget=fat_target,
        totalCaloriesConsumed=total_calories_in,
        totalCaloriesBurned=total_calories_out,
        totalActivityMinutes=total_active_minutes,
        totalFoodEntries=total_food_entries,
        totalActivityEntries=total_activity_entries,
        avgCaloriesConsumed=avg_calories_in,
        avgCaloriesBurned=avg_calories_burn,
        avgActiveDayCaloriesBurned=avg_active_day_burn,
        avgProtein=avg_protein,
        avgCarbs=avg_carbs,
        avgFat=avg_fat,
        calorieTargetPct=_pct(avg_calories_in, intake_target) if days_tracked_food > 0 else 0,
        burnTargetPct=_pct(avg_calories_burn, burn_target) if total_activity_entries > 0 else 0,
        proteinTargetPct=_pct(avg_protein, protein_target) if days_with_macro_data > 0 else 0,
        carbsTargetPct=_pct(avg_carbs, carbs_target) if days_with_macro_data > 0 else 0,
        fatTargetPct=_pct(avg_fat, fat_target) if days_with_macro_data > 0 else 0,
        daysTrackedFood=days_tracked_food,
        daysTrackedActivity=days_tracked_activity,
        daysWithAnyLog=days_with_any_log,
        daysWithMacroData=days_with_macro_data,
        legacyEntriesWithoutMacros=legacy_entries_without_macros,
        consistencyScore=consistency_score,
        missingLogDays=missing_log_days,
        missingFoodDays=missing_food_days,
        missingActivityDays=missing_activity_days,
        hasCompleteProfile=has_complete_profile,
        dailyBreakdown=breakdown,
    )


def _build_empty_week_insights(metrics: WeeklyMetricsSummary) -> WeeklyInsightsData:
    """Return honest starter guidance without calling Gemini when no logs exist yet."""
    profile_tip = (
        "Complete your age, weight, and goal in Profile so future reports calibrate your targets accurately."
        if not metrics.hasCompleteProfile
        else f"Your daily targets are set to {metrics.dailyCalorieIntakeTarget} kcal intake and {metrics.dailyCalorieBurnTarget} kcal burn."
    )
    return WeeklyInsightsData(
        summary=(
            f"No meals or workouts were logged between {metrics.startDate} and {metrics.endDate} "
            f"(0 of {metrics.daysAnalyzed} days tracked)."
        ),
        nutritionInsights=[
            f"No food entries were recorded across the {metrics.daysAnalyzed}-day window.",
            f"Target daily intake is {metrics.dailyCalorieIntakeTarget} kcal (P: {metrics.dailyProteinTarget}g, C: {metrics.dailyCarbsTarget}g, F: {metrics.dailyFatTarget}g).",
        ],
        activityInsights=[
            f"No workouts or activity sessions were logged during this {metrics.daysAnalyzed}-day period.",
            f"Aim to build toward your daily activity burn target of {metrics.dailyCalorieBurnTarget} kcal.",
        ],
        progressObservations=[
            f"All {len(metrics.missingLogDays)} days in this window have missing food and activity logs: {', '.join(metrics.missingLogDays)}.",
            profile_tip,
        ],
        recommendations=[
            "Log at least one meal or snack today (manually or with AI Food Snap) to establish your baseline.",
            "Record your next walk, run, or training session to start tracking weekly calorie burn.",
            "Include protein, carbs, and fat grams on food entries for deeper macro feedback.",
        ],
        aiGenerated=False,
    )


def _build_weekly_prompts(user: User, metrics: WeeklyMetricsSummary) -> tuple[str, str]:
    """Build grounded system instruction and bounded user analytics prompt for Gemini."""
    goal_text = _GOAL_DESCRIPTIONS.get(metrics.goal or "", "Not set yet")
    bmi_text = "Not available"
    if user.weight and user.height and user.height > 0:
        bmi_text = f"{user.weight / ((user.height / 100.0) ** 2):.1f}"

    system_instruction = (
        "You are FitTrack's Weekly Fitness Analyst. Produce concise, evidence-based, structured JSON "
        "weekly nutrition, activity, progress, and coaching insights.\n\n"
        "STRICT GROUNDING RULES:\n"
        "1. Rely ONLY on the verified user metrics and daily logs provided below.\n"
        "2. NEVER invent meals, workouts, calorie values, weights, or progress on unlogged days.\n"
        "3. Explicitly highlight days with missing logs and any food entries lacking macro data.\n"
        "4. If the user's profile is incomplete, note that targets use defaults and suggest updating Profile.\n"
        "5. Keep each bullet concise (1-2 sentences) and return 2-4 bullets per list field plus a 2-sentence summary."
    )

    daily_lines = [
        (
            f"- {d.date} ({d.dayLabel}): intake={d.caloriesConsumed} kcal ({d.foodEntriesCount} meals; "
            f"P={d.protein:g}g C={d.carbs:g}g F={d.fat:g}g, macro_entries={d.macroEntriesCount}), "
            f"burn={d.caloriesBurned} kcal ({d.activeMinutes} min, {d.activityEntriesCount} sessions)"
        )
        for d in metrics.dailyBreakdown
    ]

    prompt_lines = [
        f"WEEKLY WINDOW: {metrics.startDate} to {metrics.endDate} ({metrics.daysAnalyzed} days UTC)",
        "USER PROFILE & TARGETS:",
        f"- Username: {user.username}",
        f"- Profile Complete: {'Yes' if metrics.hasCompleteProfile else 'No (some metrics missing)'}",
        f"- Age: {user.age if user.age is not None else 'Not set'} | Weight: {f'{user.weight} kg' if user.weight is not None else 'Not set'} | Height: {f'{user.height} cm' if user.height is not None else 'Not set'} | BMI: {bmi_text}",
        f"- Goal: {goal_text}",
        f"- Daily Targets: Intake {metrics.dailyCalorieIntakeTarget} kcal | Burn {metrics.dailyCalorieBurnTarget} kcal | Protein {metrics.dailyProteinTarget}g | Carbs {metrics.dailyCarbsTarget}g | Fat {metrics.dailyFatTarget}g",
        "",
        "WEEKLY SUMMARY METRICS:",
        f"- Food Logging: {metrics.totalFoodEntries} entries across {metrics.daysTrackedFood}/{metrics.daysAnalyzed} days | Total intake={metrics.totalCaloriesConsumed} kcal | Avg on food-tracked days={metrics.avgCaloriesConsumed:g} kcal ({metrics.calorieTargetPct}% of target)",
        f"- Macro Averages (across {metrics.daysWithMacroData} macro-tracked days): Protein={metrics.avgProtein:g}g ({metrics.proteinTargetPct}% of target), Carbs={metrics.avgCarbs:g}g ({metrics.carbsTargetPct}% of target), Fat={metrics.avgFat:g}g ({metrics.fatTargetPct}% of target)",
        f"- Legacy Food Entries Without Macros: {metrics.legacyEntriesWithoutMacros}",
        f"- Activity Summary: {metrics.totalActivityEntries} workouts across {metrics.daysTrackedActivity}/{metrics.daysAnalyzed} active days | Total duration={metrics.totalActivityMinutes} min | Total burned={metrics.totalCaloriesBurned} kcal | 7-day avg burn={metrics.avgCaloriesBurned:g} kcal/day ({metrics.burnTargetPct}% of daily target) | Avg on active days={metrics.avgActiveDayCaloriesBurned:g} kcal",
        f"- Consistency Score: {metrics.consistencyScore}% ({metrics.daysWithAnyLog}/{metrics.daysAnalyzed} days with logs)",
        f"- Missing All Logs Days: {', '.join(metrics.missingLogDays) if metrics.missingLogDays else 'None'}",
        f"- Missing Food Log Days: {', '.join(metrics.missingFoodDays) if metrics.missingFoodDays else 'None'}",
        f"- Missing Activity Log Days: {', '.join(metrics.missingActivityDays) if metrics.missingActivityDays else 'None'}",
        "",
        "DAILY BREAKDOWN:",
        *daily_lines,
    ]
    return system_instruction, "\n".join(prompt_lines)


def analyze_weekly_progress(
    db: Session,
    user: User,
    *,
    days: int = 7,
    include_ai: bool = True,
    reference_date: Optional[date] = None,
) -> WeeklyAnalysisResponse:
    """Compute weekly metrics and optionally enrich them with Gemini AI insights."""
    metrics = compute_weekly_metrics(
        db,
        user,
        days=days,
        reference_date=reference_date,
    )

    if not include_ai:
        return WeeklyAnalysisResponse(metrics=metrics, insights=None)

    if metrics.totalFoodEntries == 0 and metrics.totalActivityEntries == 0:
        return WeeklyAnalysisResponse(
            metrics=metrics,
            insights=_build_empty_week_insights(metrics),
        )

    system_instruction, analysis_prompt = _build_weekly_prompts(user, metrics)
    insights = gemini_service.generate_weekly_insights(
        system_instruction=system_instruction,
        analysis_prompt=analysis_prompt,
    )
    return WeeklyAnalysisResponse(metrics=metrics, insights=insights)

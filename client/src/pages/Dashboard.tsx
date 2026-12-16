import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ActivityIcon,
  ArrowRightIcon,
  BarChart3Icon,
  BotIcon,
  CheckIcon,
  DropletIcon,
  DumbbellIcon,
  FlameIcon,
  PlusIcon,
  RulerIcon,
  ScaleIcon,
  SparklesIcon,
  TargetIcon,
  TrendingUpIcon,
  TrophyIcon,
  UtensilsIcon,
  WheatIcon,
} from "lucide-react";

import {
  computeMacroTargets,
  getMotivationalMessage,
  sumMacros,
} from "../assets/assets";
import { useAppContext } from "../context/AppContext";
import type { ActivityEntry, FoodEntry } from "../types/index";
import TopBar from "../components/TopBar";
import ProgressBar from "../components/ui/ProgressBar";
import CaloriesChart from "../components/CaloriesChart";

const Dashboard = () => {
  const { user, allActivityLogs, allFoodLogs } = useAppContext();

  const today = new Date().toISOString().split("T")[0];

  const todayFood = useMemo(
    () =>
      allFoodLogs.filter(
        (f: FoodEntry) => f.createdAt?.split("T")[0] === today,
      ),
    [allFoodLogs, today],
  );

  const todayActivities = useMemo(
    () =>
      allActivityLogs.filter(
        (f: ActivityEntry) => f.createdAt?.split("T")[0] === today,
      ),
    [allActivityLogs, today],
  );

  // Real active days logged across the last 7 UTC days
  const weeklyActiveDays = useMemo(() => {
    const allowedDates = new Set<string>();
    const base = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() - i);
      allowedDates.add(d.toISOString().split("T")[0]);
    }
    const loggedDates = new Set<string>();
    for (const item of allFoodLogs) {
      const day = item.createdAt?.split("T")[0];
      if (day && allowedDates.has(day)) loggedDates.add(day);
    }
    for (const item of allActivityLogs) {
      const day = item.createdAt?.split("T")[0];
      if (day && allowedDates.has(day)) loggedDates.add(day);
    }
    return loggedDates.size;
  }, [allFoodLogs, allActivityLogs]);

  const DAILY_CALORIE_LIMIT = user?.dailyCalorieIntake || 2000;
  const DAILY_BURN_TARGET = user?.dailyCalorieBurn || 400;
  const macroTargets = computeMacroTargets(user);
  const todayMacros = sumMacros(todayFood);

  const totalCalories = todayFood.reduce((sum, item) => sum + item.calories, 0);
  const remainingCalories = DAILY_CALORIE_LIMIT - totalCalories;
  const caloriePct =
    DAILY_CALORIE_LIMIT > 0
      ? Math.round((totalCalories / DAILY_CALORIE_LIMIT) * 100)
      : 0;

  const proteinPct =
    macroTargets.protein > 0
      ? Math.round((todayMacros.protein / macroTargets.protein) * 100)
      : 0;
  const carbsPct =
    macroTargets.carbs > 0
      ? Math.round((todayMacros.carbs / macroTargets.carbs) * 100)
      : 0;
  const fatPct =
    macroTargets.fat > 0
      ? Math.round((todayMacros.fat / macroTargets.fat) * 100)
      : 0;

  const totalActivityMinutes = todayActivities.reduce(
    (sum, item) => sum + item.duration,
    0,
  );
  const totalBurned = todayActivities.reduce(
    (sum, item) => sum + (item.calories || 0),
    0,
  );
  const burnPct =
    DAILY_BURN_TARGET > 0
      ? Math.round((totalBurned / DAILY_BURN_TARGET) * 100)
      : 0;

  const motivation = getMotivationalMessage(
    totalCalories,
    totalActivityMinutes,
    DAILY_CALORIE_LIMIT,
  );

  // SVG Calorie Ring Geometry
  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedRingPct = Math.min(Math.max(caloriePct, 0), 100);
  const ringOffset =
    ringCircumference - (clampedRingPct / 100) * ringCircumference;

  const isOverCalories = remainingCalories < 0;
  const ringStatusLabel =
    todayFood.length === 0 && todayActivities.length === 0
      ? "Ready to Start"
      : isOverCalories
        ? "Over Target"
        : "On Track";

  const ringStrokeColor = isOverCalories
    ? "#B91C1C"
    : caloriePct >= 85
      ? "#D97724"
      : "#3D9A6B";

  const kpiCards = [
    {
      title: "Calories",
      value: `${totalCalories.toLocaleString()}`,
      unit: "kcal",
      subtitle: `${caloriePct}% of ${DAILY_CALORIE_LIMIT.toLocaleString()} goal`,
      cardClass: "ft-kpi-peach",
      icon: FlameIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3A251D]",
      iconColor: "text-[#D97724] dark:text-[#FBBF24]",
    },
    {
      title: "Protein",
      value: `${todayMacros.protein}`,
      unit: "g",
      subtitle: `${proteinPct}% of ${macroTargets.protein}g target`,
      cardClass: "ft-kpi-sage",
      icon: DumbbellIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#233A2C]",
      iconColor: "text-[#3D9A6B] dark:text-[#6EE7B7]",
    },
    {
      title: "Carbs",
      value: `${todayMacros.carbs}`,
      unit: "g",
      subtitle: `${carbsPct}% of ${macroTargets.carbs}g target`,
      cardClass: "ft-kpi-orange",
      icon: WheatIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3D2B1B]",
      iconColor: "text-[#D97724] dark:text-[#F59E0B]",
    },
    {
      title: "Fat",
      value: `${todayMacros.fat}`,
      unit: "g",
      subtitle: `${fatPct}% of ${macroTargets.fat}g target`,
      cardClass: "ft-kpi-rose",
      icon: DropletIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3B2326]",
      iconColor: "text-[#590907] dark:text-[#F4B4A8]",
    },
  ];

  const macroAndBurnBars = [
    {
      label: "Protein",
      consumed: todayMacros.protein,
      target: macroTargets.protein,
      unit: "g",
      fillClassName: "bg-[#3D9A6B]",
      textClass: "text-[#2E7D54] dark:text-[#6EE7B7]",
    },
    {
      label: "Carbs",
      consumed: todayMacros.carbs,
      target: macroTargets.carbs,
      unit: "g",
      fillClassName: "bg-[#D97724]",
      textClass: "text-[#B45309] dark:text-[#FBBF24]",
    },
    {
      label: "Fat",
      consumed: todayMacros.fat,
      target: macroTargets.fat,
      unit: "g",
      fillClassName: "bg-[#8C4A47] dark:bg-[#D48A84]",
      textClass: "text-[#590907] dark:text-[#F4B4A8]",
    },
    {
      label: "Activity Burn",
      consumed: totalBurned,
      target: DAILY_BURN_TARGET,
      unit: " kcal",
      fillClassName: "bg-[#590907] dark:bg-[#C85A50]",
      textClass: "text-[#590907] dark:text-[#F4B4A8]",
    },
  ];

  const quickActions = [
    {
      label: "Add Food",
      to: "/food",
      icon: UtensilsIcon,
      bg: "bg-[#DCE8DC] dark:bg-[#1A2E23]",
      color: "text-[#3D9A6B] dark:text-[#6EE7B7]",
    },
    {
      label: "Add Activity",
      to: "/activity",
      icon: PlusIcon,
      bg: "bg-[#F5D9CB] dark:bg-[#2E1F19]",
      color: "text-[#D97724] dark:text-[#F59E0B]",
    },
    {
      label: "Open Coach",
      to: "/coach",
      icon: BotIcon,
      bg: "bg-[#EAD0D0] dark:bg-[#2E1C1E]",
      color: "text-[#590907] dark:text-[#F4B4A8]",
    },
    {
      label: "View Analyst",
      to: "/analyst",
      icon: BarChart3Icon,
      bg: "bg-[#F7E5CF] dark:bg-[#302216]",
      color: "text-[#B45309] dark:text-[#FBBF24]",
    },
  ];

  return (
    <div className="dashboard-ivory-page">
      <TopBar searchPlaceholder="Search pages, meals, or coach..." />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Welcome Greeting + Weekly Goal Pill */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#29231F] dark:text-[#F8F1E5] tracking-tight truncate">
              Welcome back, {user?.username || "Athlete"}! 👋
            </h1>
            <p className="text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-1">
              Stay consistent. Reach your daily calorie, macro, and activity goals.
            </p>
          </div>

          <Link
            to="/analyst"
            className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#590907] hover:bg-[#3D0808] text-[#FFF9F2] shadow-sm transition-colors shrink-0"
          >
            <TargetIcon className="size-4 text-[#F5D9CB]" />
            <span className="text-xs font-medium text-[#E6CBC8]">
              Weekly Goal
            </span>
            <span className="text-sm font-bold text-white">
              {weeklyActiveDays} / 7 days
            </span>
          </Link>
        </div>

        {/* Row 1: 4 Signature Accent KPI Cards (Calories, Protein, Carbs, Fat) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className={`${card.cardClass} p-4 sm:p-5 flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {card.title}
                  </span>
                  <div
                    className={`size-9 rounded-xl ${card.iconBg} flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    <Icon className={`size-4.5 ${card.iconColor}`} />
                  </div>
                </div>

                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-[#29231F] dark:text-[#F8F1E5] tracking-tight">
                    {card.value}{" "}
                    <span className="text-sm font-medium text-[#6E6259] dark:text-[#B9ADA2]">
                      {card.unit}
                    </span>
                  </p>
                  <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                    {card.subtitle}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Row 2: Calorie Trend Area Chart + Daily Nutrition Progress Ring */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Your Calorie Trend */}
          <div className="dashboard-pearl-card p-5 lg:col-span-8 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                  Your Calorie Trend
                </h2>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                  7-day intake vs activity burn (UTC)
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#DCE8DC] dark:bg-[#1A2E23] text-[#246644] dark:text-[#6EE7B7] text-xs font-bold">
                  Today: {totalCalories.toLocaleString()} kcal
                </span>
                <Link
                  to="/analyst"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#590907] dark:text-[#F4B4A8] hover:underline"
                >
                  Details
                  <ArrowRightIcon className="size-3.5" />
                </Link>
              </div>
            </div>

            <CaloriesChart />
          </div>

          {/* Daily Nutrition Progress */}
          <div className="dashboard-pearl-card p-5 lg:col-span-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-base font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                Daily Nutrition Progress
              </h2>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  isOverCalories
                    ? "bg-red-100 text-red-700 dark:bg-red-900/35 dark:text-red-300"
                    : "bg-[#DCE8DC] text-[#246644] dark:bg-[#1A2E23] dark:text-[#6EE7B7]"
                }`}
              >
                {ringStatusLabel}
              </span>
            </div>

            <div className="relative flex items-center justify-center my-2">
              <svg
                className="size-36 -rotate-90"
                viewBox="0 0 140 140"
                aria-label={`Daily calorie goal progress ${caloriePct}%`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="11"
                  className="stroke-[#EFE3D5] dark:stroke-[#3A2D28]"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="11"
                  strokeLinecap="round"
                  stroke={ringStrokeColor}
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div className="size-5 rounded-full bg-[#DCE8DC] dark:bg-[#1A2E23] flex items-center justify-center mb-1">
                  <CheckIcon className="size-3 text-[#3D9A6B]" />
                </div>
                <span className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5] leading-none">
                  {caloriePct}%
                </span>
                <span className="text-[11px] text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  {remainingCalories >= 0
                    ? `${remainingCalories} kcal left`
                    : `${Math.abs(remainingCalories)} kcal over`}
                </span>
              </div>
            </div>

            {/* Compact Macro + Burn Bars */}
            <div className="space-y-2.5 pt-3 border-t border-[#EFE3D5] dark:border-[#3A2D28]">
              {macroAndBurnBars.map((bar) => (
                <div key={bar.label} className="space-y-1">
                  <div className="flex justify-between items-baseline text-xs">
                    <span className="font-medium text-[#29231F] dark:text-[#F8F1E5]">
                      {bar.label}
                    </span>
                    <span className={`font-semibold ${bar.textClass}`}>
                      {bar.consumed}
                      {bar.unit} / {bar.target}
                      {bar.unit}
                    </span>
                  </div>
                  <ProgressBar
                    value={bar.consumed}
                    max={bar.target}
                    fillClassName={bar.fillClassName}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 3: Quick Actions + Motivation Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Quick Actions */}
          <div className="dashboard-pearl-card p-5 lg:col-span-6">
            <h2 className="text-base font-semibold text-[#29231F] dark:text-[#F8F1E5] mb-3.5">
              Quick Actions
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.to}
                    to={action.to}
                    className="group flex flex-col items-center justify-center gap-2 p-3.5 rounded-2xl bg-[#F8F1E5]/70 dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] hover:border-[#590907]/50 dark:hover:border-[#C85A50] transition-all text-center"
                  >
                    <div
                      className={`size-10 rounded-xl ${action.bg} flex items-center justify-center group-hover:scale-105 transition-transform`}
                    >
                      <Icon className={`size-4.5 ${action.color}`} />
                    </div>
                    <span className="text-xs font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                      {action.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Stronger Than Yesterday / Motivation Banner */}
          <div className="lg:col-span-6 rounded-2xl bg-gradient-to-br from-[#590907] via-[#4C0807] to-[#7D2B1D] dark:from-[#4C0807] dark:to-[#2B1510] text-white p-5 shadow-[0_6px_24px_rgba(89,9,7,0.2)] flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold text-[#F5D9CB]">
                  <SparklesIcon className="size-3" />
                  Daily Motivation
                </div>
                <h2 className="text-lg sm:text-xl font-bold leading-snug">
                  Stronger Than Yesterday
                </h2>
                <p className="text-xs sm:text-sm text-[#F5D9CB]">
                  {motivation.emoji} {motivation.text}
                </p>
              </div>
              <div className="size-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <TrophyIcon className="size-5.5 text-[#FBBF24]" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/15">
              <span className="text-xs text-[#E6CBC8]">
                Today: {todayFood.length} meal(s) · {todayActivities.length} workout(s) · {totalActivityMinutes} active min
              </span>
              <Link
                to="/coach"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF9F2] hover:bg-[#F5D9CB] text-[#590907] text-xs font-bold transition-colors shrink-0"
              >
                Keep Going
                <ArrowRightIcon className="size-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Row 4: Activity Overview, Fitness Goal, Body Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* Activity Overview */}
          <div className="dashboard-pearl-card p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-[#F7E5CF] dark:bg-[#302216] flex items-center justify-center">
                  <ActivityIcon className="size-5 text-[#D97724]" />
                </div>
                <div>
                  <h3 className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    Activity Overview
                  </h3>
                  <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                    Today&apos;s workout balance
                  </p>
                </div>
              </div>
              <Link
                to="/activity"
                className="text-xs font-semibold text-[#590907] dark:text-[#F4B4A8] hover:underline"
              >
                Log →
              </Link>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center py-2 border-b border-[#EFE3D5] dark:border-[#3A2D28]">
                <span className="text-[#6E6259] dark:text-[#B9ADA2]">
                  Active Minutes
                </span>
                <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                  {totalActivityMinutes} min
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-[#EFE3D5] dark:border-[#3A2D28]">
                <span className="text-[#6E6259] dark:text-[#B9ADA2]">
                  Calories Burned
                </span>
                <span className="font-semibold text-[#D97724]">
                  {totalBurned} kcal ({burnPct}%)
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-[#EFE3D5] dark:border-[#3A2D28]">
                <span className="text-[#6E6259] dark:text-[#B9ADA2]">
                  Workouts Logged
                </span>
                <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                  {todayActivities.length}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-[#6E6259] dark:text-[#B9ADA2]">
                  Meals Logged
                </span>
                <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                  {todayFood.length}
                </span>
              </div>
            </div>
          </div>

          {/* Fitness Goal */}
          {user && (
            <div className="dashboard-pearl-card p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="size-10 rounded-xl bg-[#EAD0D0] dark:bg-[#2E1C1E] flex items-center justify-center">
                    <TrendingUpIcon className="size-5 text-[#590907] dark:text-[#F4B4A8]" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                      Your Fitness Goal
                    </h3>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Personal daily targets
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F5D9CB]/50 dark:bg-[#2E1F19] border border-[#E9C3B0]/60 dark:border-[#4A3027] mb-3">
                  <p className="text-base font-bold text-[#590907] dark:text-[#F4B4A8]">
                    {user.goal === "lose" && "🔥 Lose Weight"}
                    {user.goal === "maintain" && "⚖️ Maintain Weight"}
                    {user.goal === "gain" && "💪 Gain Muscle"}
                    {!user.goal && "Goal not set yet"}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-[#6E6259] dark:text-[#B9ADA2]">
                  <span>Daily Intake Target</span>
                  <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {DAILY_CALORIE_LIMIT.toLocaleString()} kcal
                  </span>
                </div>
                <div className="flex justify-between text-[#6E6259] dark:text-[#B9ADA2]">
                  <span>Daily Burn Target</span>
                  <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {DAILY_BURN_TARGET.toLocaleString()} kcal
                  </span>
                </div>
                <div className="flex justify-between text-[#6E6259] dark:text-[#B9ADA2]">
                  <span>Target Split (P/C/F)</span>
                  <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {macroTargets.protein}g / {macroTargets.carbs}g /{" "}
                    {macroTargets.fat}g
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Body Metrics */}
          {user && (
            <div className="dashboard-pearl-card p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-xl bg-[#DCE8DC] dark:bg-[#1A2E23] flex items-center justify-center">
                    <ScaleIcon className="size-5 text-[#3D9A6B] dark:text-[#6EE7B7]" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                      Body Metrics
                    </h3>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Profile snapshot
                    </p>
                  </div>
                </div>
                <Link
                  to="/profile"
                  className="text-xs font-semibold text-[#590907] dark:text-[#F4B4A8] hover:underline"
                >
                  Edit
                </Link>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2 text-[#6E6259] dark:text-[#B9ADA2]">
                    <ScaleIcon className="size-4" />
                    Weight
                  </span>
                  <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {user.weight ? `${user.weight} kg` : "Not set"}
                  </span>
                </div>

                {Boolean(user.height) && (
                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-2 text-[#6E6259] dark:text-[#B9ADA2]">
                      <RulerIcon className="size-4" />
                      Height
                    </span>
                    <span className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                      {user.height} cm
                    </span>
                  </div>
                )}

                {Boolean(user.weight) && Boolean(user.height) && (
                  <div className="pt-2.5 border-t border-[#EFE3D5] dark:border-[#3A2D28]">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-medium text-[#29231F] dark:text-[#D5C9BE]">
                        Estimated BMI
                      </span>
                      {(() => {
                        const bmi = (
                          Number(user.weight) /
                          Math.pow(Number(user.height) / 100, 2)
                        ).toFixed(1);
                        const numBmi = Number(bmi);
                        const color =
                          numBmi < 18.5
                            ? "text-blue-600 dark:text-blue-400"
                            : numBmi < 25
                              ? "text-[#3D9A6B] dark:text-[#6EE7B7]"
                              : numBmi < 30
                                ? "text-[#D97724] dark:text-[#FBBF24]"
                                : "text-red-600 dark:text-red-400";

                        return (
                          <span className={`text-base font-bold ${color}`}>
                            {bmi}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="h-2 w-full bg-[#EFE3D5] dark:bg-[#3A2D28] rounded-full overflow-hidden flex">
                      <div className="flex-1 bg-blue-400/60" />
                      <div className="flex-1 bg-[#3D9A6B]/70" />
                      <div className="flex-1 bg-[#D97724]/65" />
                      <div className="flex-1 bg-red-500/60" />
                    </div>
                    <div className="flex justify-between mt-1 text-[10px] text-[#7D7166] dark:text-[#A89B90]">
                      <span>18.5</span>
                      <span>25</span>
                      <span>30</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;

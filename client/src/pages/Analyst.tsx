import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ActivityIcon,
  AlertCircleIcon,
  CalendarIcon,
  DumbbellIcon,
  FlameIcon,
  HamburgerIcon,
  LightbulbIcon,
  Loader2Icon,
  RefreshCwIcon,
  SparklesIcon,
  TargetIcon,
  TrendingUpIcon,
  TrophyIcon,
  UtensilsIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import toast from "react-hot-toast";

import api, { getApiErrorMessage } from "../configs/api";
import { useTheme } from "../context/ThemeContext";
import TopBar from "../components/TopBar";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import ProgressBar from "../components/ui/ProgressBar";
import type { WeeklyAnalysisResponse } from "../types";

type AnalystTab = "overview" | "nutrition" | "activity" | "insights";

const Analyst = () => {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [daysWindow, setDaysWindow] = useState<7 | 14 | 30>(7);
  const [activeTab, setActiveTab] = useState<AnalystTab>("overview");
  const [analysis, setAnalysis] = useState<WeeklyAnalysisResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadWeeklyAnalysis = useCallback(
    async (isManualRefresh = false, targetDays: 7 | 14 | 30 = daysWindow) => {
      if (isManualRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setPageError(null);
      setAiError(null);

      try {
        const { data } = await api.get<WeeklyAnalysisResponse>(
          "/api/analyst/weekly",
          { params: { days: targetDays } },
        );
        setAnalysis(data);
      } catch (error: unknown) {
        const aiErrMsg = getApiErrorMessage(
          error,
          "Unable to generate AI insights right now.",
        );

        try {
          const { data: metricsOnly } = await api.get<WeeklyAnalysisResponse>(
            "/api/analyst/weekly",
            { params: { days: targetDays, include_ai: false } },
          );
          setAnalysis(metricsOnly);
          setAiError(aiErrMsg);
          toast.error(aiErrMsg);
        } catch (metricsError: unknown) {
          const fatalMsg = getApiErrorMessage(
            metricsError,
            "Failed to load fitness analysis.",
          );
          setPageError(fatalMsg);
          toast.error(fatalMsg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [daysWindow],
  );

  useEffect(() => {
    loadWeeklyAnalysis(false, daysWindow);
  }, [loadWeeklyAnalysis, daysWindow]);

  const metrics = analysis?.metrics;
  const insights = analysis?.insights;
  const isEmptyWeek =
    Boolean(metrics) &&
    metrics!.totalFoodEntries === 0 &&
    metrics!.totalActivityEntries === 0;

  const macroCards = metrics
    ? [
        {
          label: "Avg Protein",
          avg: metrics.avgProtein,
          target: metrics.dailyProteinTarget,
          pct: metrics.proteinTargetPct,
          fillClassName: "bg-[#3D9A6B]",
          textClassName: "text-[#2E7D54] dark:text-[#6EE7B7]",
        },
        {
          label: "Avg Carbs",
          avg: metrics.avgCarbs,
          target: metrics.dailyCarbsTarget,
          pct: metrics.carbsTargetPct,
          fillClassName: "bg-[#D97724]",
          textClassName: "text-[#B45309] dark:text-[#FBBF24]",
        },
        {
          label: "Avg Fat",
          avg: metrics.avgFat,
          target: metrics.dailyFatTarget,
          pct: metrics.fatTargetPct,
          fillClassName: "bg-[#590907] dark:bg-[#C85A50]",
          textClassName: "text-[#590907] dark:text-[#F4B4A8]",
        },
      ]
    : [];

  const insightSections = insights
    ? [
        {
          title: "Nutrition Insights",
          icon: UtensilsIcon,
          iconBg: "bg-[#DCE8DC] dark:bg-[#1A2E23]",
          iconColor: "text-[#3D9A6B] dark:text-[#6EE7B7]",
          items: insights.nutritionInsights,
        },
        {
          title: "Activity Insights",
          icon: ActivityIcon,
          iconBg: "bg-[#F5D9CB] dark:bg-[#2E1F19]",
          iconColor: "text-[#D97724] dark:text-[#F59E0B]",
          items: insights.activityInsights,
        },
        {
          title: "Progress & Tracking Gaps",
          icon: TrendingUpIcon,
          iconBg: "bg-[#F7E5CF] dark:bg-[#302216]",
          iconColor: "text-[#B45309] dark:text-[#FBBF24]",
          items: insights.progressObservations,
        },
        {
          title: "Next Week Recommendations",
          icon: TargetIcon,
          iconBg: "bg-[#EAD0D0] dark:bg-[#2E1C1E]",
          iconColor: "text-[#590907] dark:text-[#F4B4A8]",
          items: insights.recommendations,
        },
      ]
    : [];

  const chartData =
    metrics?.dailyBreakdown.map((day) => ({
      name: metrics.daysAnalyzed > 10 ? day.date.slice(5) : day.dayLabel,
      date: day.date,
      Intake: day.caloriesConsumed,
      Burn: day.caloriesBurned,
    })) || [];

  const showNutritionSection =
    activeTab === "overview" || activeTab === "nutrition";
  const showChartSection =
    activeTab === "overview" ||
    activeTab === "nutrition" ||
    activeTab === "activity";
  const showInsightsSection =
    activeTab === "overview" || activeTab === "insights";

  return (
    <div className="page-container">
      <TopBar searchPlaceholder="Search pages or insights..." />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Header Row: Title + Select Period Pill Selector */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
              Weekly Fitness Analyst
            </h1>
            <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
              {metrics
                ? `${metrics.daysAnalyzed}-day nutrition, macro & activity review (${metrics.startDate} to ${metrics.endDate})`
                : "Nutrition, macro & activity consistency analytics"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-[#6E6259] dark:text-[#B9ADA2]">
              Select Period:
            </span>
            <div className="inline-flex rounded-full bg-[#FFF9F2] dark:bg-[#231B18] p-1 border border-[#E5D6C3] dark:border-[#3A2D28]">
              {([7, 14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={isLoading || isRefreshing}
                  onClick={() => setDaysWindow(days)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    daysWindow === days
                      ? "bg-[#590907] text-white shadow-xs"
                      : "text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#29231F] dark:hover:text-white"
                  }`}
                >
                  {days} Days
                </button>
              ))}
            </div>

            <Button
              variant="secondary"
              onClick={() => loadWeeklyAnalysis(true, daysWindow)}
              disabled={isLoading || isRefreshing}
              className="rounded-full py-2 px-3.5 text-xs"
            >
              <RefreshCwIcon
                className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </Button>
          </div>
        </div>

        {isLoading ? (
          <Card className="py-16 flex flex-col items-center justify-center gap-3 text-[#6E6259] dark:text-[#B9ADA2]">
            <Loader2Icon className="size-8 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
            <p className="text-sm font-medium">
              Analyzing your {daysWindow}-day nutrition and activity records...
            </p>
          </Card>
        ) : pageError || !metrics ? (
          <Card className="py-12 flex flex-col items-center text-center gap-4">
            <div className="size-12 rounded-2xl bg-red-50 dark:bg-red-950/35 flex items-center justify-center">
              <AlertCircleIcon className="size-6 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                Unable to Load Report
              </h2>
              <p className="text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-1 max-w-md">
                {pageError || "Something went wrong while loading your stats."}
              </p>
            </div>
            <Button onClick={() => loadWeeklyAnalysis(true, daysWindow)}>
              <RefreshCwIcon className="size-4" />
              Retry Analysis
            </Button>
          </Card>
        ) : (
          <>
            {/* 4 Accent KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
              <div className="ft-kpi-peach p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    Avg Calories
                  </span>
                  <div className="size-8 rounded-xl bg-[#FFF9F2] dark:bg-[#3A251D] flex items-center justify-center shrink-0">
                    <HamburgerIcon className="size-4 text-[#D97724] dark:text-[#FBBF24]" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  {metrics.avgCaloriesConsumed.toLocaleString()}{" "}
                  <span className="text-xs font-medium text-[#6E6259] dark:text-[#B9ADA2]">
                    kcal
                  </span>
                </p>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  Target {metrics.dailyCalorieIntakeTarget} ·{" "}
                  {metrics.calorieTargetPct}% ({metrics.daysTrackedFood}/
                  {metrics.daysAnalyzed}d)
                </p>
              </div>

              <div className="ft-kpi-sage p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    Avg Protein
                  </span>
                  <div className="size-8 rounded-xl bg-[#FFF9F2] dark:bg-[#233A2C] flex items-center justify-center shrink-0">
                    <DumbbellIcon className="size-4 text-[#3D9A6B] dark:text-[#6EE7B7]" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  {metrics.avgProtein} g
                </p>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  Goal {metrics.dailyProteinTarget}g ({metrics.proteinTargetPct}%)
                </p>
              </div>

              <div className="ft-kpi-orange p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    Total Activity
                  </span>
                  <div className="size-8 rounded-xl bg-[#FFF9F2] dark:bg-[#3D2B1B] flex items-center justify-center shrink-0">
                    <FlameIcon className="size-4 text-[#D97724] dark:text-[#F59E0B]" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  {metrics.totalActivityMinutes} min
                </p>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  {metrics.totalActivityEntries} workouts ·{" "}
                  {metrics.totalCaloriesBurned} kcal
                </p>
              </div>

              <div className="ft-kpi-rose p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    Consistency
                  </span>
                  <div className="size-8 rounded-xl bg-[#FFF9F2] dark:bg-[#3B2326] flex items-center justify-center shrink-0">
                    <CalendarIcon className="size-4 text-[#590907] dark:text-[#F4B4A8]" />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  {metrics.consistencyScore}%
                </p>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  {metrics.daysWithAnyLog}/{metrics.daysAnalyzed} logged ·{" "}
                  {metrics.missingLogDays.length} gap(s)
                </p>
              </div>
            </div>

            {/* Navigation Underline Tabs */}
            <div className="flex items-center gap-6 border-b border-[#E5D6C3] dark:border-[#3A2D28] overflow-x-auto">
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "nutrition", label: "Nutrition" },
                  { id: "activity", label: "Activity" },
                  { id: "insights", label: "Insights" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? "border-[#590907] dark:border-[#F4B4A8] text-[#590907] dark:text-[#F4B4A8]"
                      : "border-transparent text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#29231F] dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {!metrics.hasCompleteProfile && (
              <div className="p-3.5 rounded-xl bg-[#F7E5CF]/80 dark:bg-[#302216] border border-[#EAD0B0] dark:border-[#4E3621] flex flex-wrap items-center justify-between gap-2 text-sm text-[#7C4A12] dark:text-[#FBBF24]">
                <span>
                  Your profile is missing age, weight, or goal so calorie targets use defaults.
                </span>
                <Link
                  to="/profile"
                  className="font-semibold text-[#590907] dark:text-[#F4B4A8] underline hover:no-underline"
                >
                  Update Profile
                </Link>
              </div>
            )}

            {isEmptyWeek && (
              <Card className="border-[#EAD0B0] dark:border-[#4E3621] bg-[#F7E5CF]/45 dark:bg-[#302216]/50">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                      No Logs Recorded in This Window Yet
                    </h2>
                    <p className="text-sm text-[#6E6259] dark:text-[#D5C9BE]">
                      Log meals or workouts to unlock real averages, trends, and AI recommendations.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to="/food"
                      className="px-4 py-2 rounded-xl bg-[#590907] hover:bg-[#3D0808] text-white text-sm font-semibold transition-colors"
                    >
                      Log Food
                    </Link>
                    <Link
                      to="/activity"
                      className="px-4 py-2 rounded-xl bg-[#FFF9F2] dark:bg-[#231B18] border border-[#E5D6C3] dark:border-[#3A2D28] text-[#29231F] dark:text-[#F8F1E5] text-sm font-semibold transition-colors"
                    >
                      Log Activity
                    </Link>
                  </div>
                </div>
              </Card>
            )}

            {/* Calorie Overview Bar Chart & Coverage Strip */}
            {showChartSection && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Calorie Overview
                    </h2>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Daily calories consumed vs calories burned ({metrics.daysAnalyzed} days UTC)
                    </p>
                  </div>
                </div>

                <div className="w-full h-[260px] mt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 10, right: 10, left: -22, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={isDark ? "#3A2D28" : "#EADFD0"}
                      />
                      <XAxis
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        tick={{
                          fill: isDark ? "#B9ADA2" : "#6E6259",
                          fontSize: 12,
                        }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{
                          fill: isDark ? "#B9ADA2" : "#6E6259",
                          fontSize: 12,
                        }}
                      />
                      <Tooltip
                        cursor={{
                          fill: isDark
                            ? "rgba(255,255,255,0.04)"
                            : "rgba(89,9,7,0.05)",
                        }}
                        contentStyle={{
                          backgroundColor: isDark ? "#231B18" : "#FFF9F2",
                          borderRadius: "12px",
                          border: `1px solid ${isDark ? "#3A2D28" : "#EFE3D5"}`,
                          color: isDark ? "#F8F1E5" : "#29231F",
                        }}
                      />
                      <Legend
                        iconType="circle"
                        wrapperStyle={{ paddingTop: "10px", fontSize: "12px" }}
                      />
                      <Bar
                        dataKey="Intake"
                        fill={isDark ? "#C85A50" : "#590907"}
                        radius={[6, 6, 0, 0]}
                        barSize={14}
                        name="Intake"
                      />
                      <Bar
                        dataKey="Burn"
                        fill={isDark ? "#E5984C" : "#D97724"}
                        radius={[6, 6, 0, 0]}
                        barSize={14}
                        name="Burn"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Per-day tracking coverage strip */}
                <div className="mt-4 pt-4 border-t border-[#EFE3D5] dark:border-[#3A2D28] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {metrics.dailyBreakdown.slice(-7).map((day) => {
                    const hasAny =
                      day.foodEntriesCount > 0 || day.activityEntriesCount > 0;
                    return (
                      <div
                        key={day.date}
                        className={`p-2.5 rounded-xl border text-xs ${
                          hasAny
                            ? "bg-[#DCE8DC]/55 dark:bg-[#1A2E23]/60 border-[#BFD6BF] dark:border-[#2B4B39]"
                            : "bg-[#F8F1E5]/70 dark:bg-[#1B1412] border-[#E5D6C3] dark:border-[#3A2D28]"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                          <span>{day.dayLabel}</span>
                          <span className="text-[11px] font-normal text-[#7D7166] dark:text-[#9E9286]">
                            {day.date.slice(5)}
                          </span>
                        </div>
                        <p className="mt-1 text-[#29231F] dark:text-[#D5C9BE]">
                          {day.foodEntriesCount > 0
                            ? `${day.caloriesConsumed} kcal`
                            : "No food"}
                        </p>
                        <p className="text-[#6E6259] dark:text-[#A89B90]">
                          {day.activityEntriesCount > 0
                            ? `${day.activeMinutes} min`
                            : "No activity"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Macro Averages vs Targets */}
            {showNutritionSection && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Macro Averages vs Targets
                    </h2>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Averaged across {metrics.daysWithMacroData} day(s) with recorded macro data
                    </p>
                  </div>
                  {metrics.legacyEntriesWithoutMacros > 0 && (
                    <span className="text-xs px-2.5 py-1 rounded-full bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] text-[#6E6259] dark:text-[#D5C9BE]">
                      {metrics.legacyEntriesWithoutMacros} legacy entry/entries missing macros
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {macroCards.map((macro) => (
                    <div
                      key={macro.label}
                      className="p-3.5 rounded-xl bg-[#F8F1E5]/75 dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] space-y-2.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-[#29231F] dark:text-[#F8F1E5]">
                          {macro.label}
                        </span>
                        <span className={`text-sm font-bold ${macro.textClassName}`}>
                          {macro.avg}g / {macro.target}g
                        </span>
                      </div>

                      <ProgressBar
                        value={macro.avg}
                        max={macro.target}
                        fillClassName={macro.fillClassName}
                      />

                      <div className="flex items-center justify-between text-xs text-[#6E6259] dark:text-[#A89B90]">
                        <span>Adherence</span>
                        <span>{macro.pct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* AI Insights Error Banner */}
            {aiError && (
              <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 flex flex-wrap items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300">
                <div className="flex items-center gap-2">
                  <AlertCircleIcon className="size-5 shrink-0" />
                  <span>{aiError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadWeeklyAnalysis(true, daysWindow)}
                  disabled={isRefreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-900/40 hover:bg-red-200 dark:hover:bg-red-900/60 text-xs font-semibold cursor-pointer"
                >
                  <RefreshCwIcon
                    className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                  />
                  Retry AI Insights
                </button>
              </div>
            )}

            {/* Key Insights Banner + Categorized Recommendations */}
            {showInsightsSection && insights && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <Card className="lg:col-span-8 flex items-start gap-4">
                    <div className="size-11 rounded-2xl bg-[#F7E5CF] dark:bg-[#302216] flex items-center justify-center shrink-0">
                      <LightbulbIcon className="size-5.5 text-[#D97724] dark:text-[#FBBF24]" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                          Key Insights
                        </h2>
                        <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-[#DCE8DC] dark:bg-[#1A2E23] text-[#246644] dark:text-[#6EE7B7] font-semibold">
                          <SparklesIcon className="size-3" />
                          {insights.aiGenerated
                            ? "Gemini AI Insights"
                            : "Baseline Summary"}
                        </span>
                      </div>
                      <p className="text-sm text-[#29231F] dark:text-[#F8F1E5] mt-2 leading-relaxed">
                        {insights.summary}
                      </p>
                    </div>
                  </Card>

                  <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-[#F5D9CB] to-[#F7E5CF] dark:from-[#2E1F19] dark:to-[#302216] border border-[#E9C3B0] dark:border-[#4A3027] p-5 flex items-center gap-4">
                    <div className="size-14 rounded-2xl bg-[#FFF9F2] dark:bg-[#3D2B1B] flex items-center justify-center shrink-0 shadow-xs">
                      <TrophyIcon className="size-7 text-[#D97724] dark:text-[#FBBF24]" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#590907] dark:text-[#F4B4A8] uppercase tracking-wider">
                        Adherence Score
                      </p>
                      <p className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5] mt-0.5">
                        {metrics.consistencyScore}% Consistent
                      </p>
                      <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
                        {metrics.daysWithAnyLog} of {metrics.daysAnalyzed} days active
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {insightSections.map((section) => {
                    const SectionIcon = section.icon;
                    return (
                      <Card key={section.title}>
                        <div className="flex items-center gap-3 mb-3">
                          <div
                            className={`size-9 rounded-xl flex items-center justify-center ${section.iconBg}`}
                          >
                            <SectionIcon
                              className={`size-4.5 ${section.iconColor}`}
                            />
                          </div>
                          <h3 className="font-bold text-[#29231F] dark:text-[#F8F1E5]">
                            {section.title}
                          </h3>
                        </div>

                        {section.items.length === 0 ? (
                          <p className="text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                            No observations available for this section yet.
                          </p>
                        ) : (
                          <ul className="space-y-2 text-sm text-[#4F433B] dark:text-[#D5C9BE] list-disc pl-5">
                            {section.items.map((item, index) => (
                              <li
                                key={`${section.title}-${index}`}
                                className="leading-relaxed"
                              >
                                {item}
                              </li>
                            ))}
                          </ul>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Analyst;

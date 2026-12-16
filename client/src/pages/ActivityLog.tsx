import React, { useMemo, useState } from "react";
import {
  ActivityIcon,
  BikeIcon,
  ClockIcon,
  DumbbellIcon,
  FlameIcon,
  FootprintsIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  TrophyIcon,
  WavesIcon,
  ZapIcon,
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

import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import type { ActivityEntry } from "../types";
import TopBar from "../components/TopBar";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import ProgressBar from "../components/ui/ProgressBar";
import {
  type DatePeriod,
  isDateWithinPeriod,
  quickActivities,
} from "../assets/assets";
import api, { getApiErrorMessage } from "../configs/api";

const ACTIVITY_ICON_MAP: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    bg: string;
    color: string;
  }
> = {
  Walking: {
    icon: FootprintsIcon,
    bg: "bg-[#DCE8DC] dark:bg-[#1A2E23]",
    color: "text-[#3D9A6B] dark:text-[#6EE7B7]",
  },
  Running: {
    icon: ZapIcon,
    bg: "bg-[#F5D9CB] dark:bg-[#2E1F19]",
    color: "text-[#D97724] dark:text-[#FBBF24]",
  },
  Cycling: {
    icon: BikeIcon,
    bg: "bg-[#F7E5CF] dark:bg-[#302216]",
    color: "text-[#B45309] dark:text-[#F59E0B]",
  },
  Swimming: {
    icon: WavesIcon,
    bg: "bg-[#E2EDF5] dark:bg-[#1B2B38]",
    color: "text-[#2E6B9E] dark:text-[#7DD3FC]",
  },
  Yoga: {
    icon: SparklesIcon,
    bg: "bg-[#EAD0D0] dark:bg-[#2E1C1E]",
    color: "text-[#590907] dark:text-[#F4B4A8]",
  },
  "Weight Training": {
    icon: DumbbellIcon,
    bg: "bg-[#F5D9CB] dark:bg-[#331F1D]",
    color: "text-[#590907] dark:text-[#F4B4A8]",
  },
};

const ActivityLog = () => {
  const { user, isUserFetched, allActivityLogs, setAllActivityLogs } =
    useAppContext();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [period, setPeriod] = useState<DatePeriod>("today");
  const [searchQuery, setSearchQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | number | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    duration: 0,
    calories: 0,
  });

  const today = new Date().toISOString().split("T")[0];

  const periodActivities = useMemo(
    () =>
      (allActivityLogs || []).filter((a: ActivityEntry) =>
        isDateWithinPeriod(a.createdAt, period, today),
      ),
    [allActivityLogs, period, today],
  );

  const activities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return periodActivities;
    return periodActivities.filter((a) => a.name.toLowerCase().includes(q));
  }, [periodActivities, searchQuery]);

  const todayActivities = useMemo(
    () =>
      (allActivityLogs || []).filter(
        (a: ActivityEntry) => a.createdAt?.split("T")[0] === today,
      ),
    [allActivityLogs, today],
  );

  // Real 7-day comparison: This Week (last 7 UTC days) vs Last Week (prior 7 UTC days)
  const weeklyTrendData = useMemo(() => {
    const rows = [];
    const base = new Date();
    for (let i = 6; i >= 0; i--) {
      const thisDate = new Date(base);
      thisDate.setUTCDate(base.getUTCDate() - i);
      const thisDateStr = thisDate.toISOString().split("T")[0];

      const prevDate = new Date(base);
      prevDate.setUTCDate(base.getUTCDate() - (i + 7));
      const prevDateStr = prevDate.toISOString().split("T")[0];

      const dayLabel = thisDate.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      });

      const thisMinutes = (allActivityLogs || [])
        .filter((a) => a.createdAt?.split("T")[0] === thisDateStr)
        .reduce((sum, a) => sum + a.duration, 0);

      const lastMinutes = (allActivityLogs || [])
        .filter((a) => a.createdAt?.split("T")[0] === prevDateStr)
        .reduce((sum, a) => sum + a.duration, 0);

      rows.push({
        name: dayLabel,
        ThisWeek: thisMinutes,
        LastWeek: lastMinutes,
      });
    }
    return rows;
  }, [allActivityLogs]);

  const totalMinutes = periodActivities.reduce((sum, a) => sum + a.duration, 0);
  const totalCalories = periodActivities.reduce((sum, a) => sum + a.calories, 0);
  const todayBurned = todayActivities.reduce((sum, a) => sum + a.calories, 0);
  const dailyBurnTarget = user?.dailyCalorieBurn || 400;
  const burnGoalPct =
    dailyBurnTarget > 0 ? Math.round((todayBurned / dailyBurnTarget) * 100) : 0;

  const resetForm = () => {
    setFormData({ name: "", duration: 0, calories: 0 });
    setEditingEntryId(null);
    setShowForm(false);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !formData.name.trim() ||
      !Number.isFinite(formData.duration) ||
      formData.duration <= 0 ||
      !Number.isFinite(formData.calories) ||
      formData.calories < 0
    ) {
      setError("Please enter a valid activity name, duration, and calories");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: formData.name.trim(),
        duration: Math.round(formData.duration),
        calories: Math.round(formData.calories),
      };

      if (editingEntryId !== null) {
        const { data } = await api.put(
          `/api/activity-logs/${editingEntryId}`,
          payload,
        );
        setAllActivityLogs((prev: ActivityEntry[]) =>
          prev.map((item) =>
            item.documentId === editingEntryId ||
            String(item.id) === String(editingEntryId)
              ? data
              : item,
          ),
        );
        toast.success("Activity updated successfully");
      } else {
        const { data } = await api.post("/api/activity-logs", payload);
        setAllActivityLogs((prev: ActivityEntry[]) => [...prev, data]);
        toast.success("Activity added successfully");
      }
      resetForm();
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Failed to save activity"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickAdd = (activity: { name: string; rate: number }) => {
    setEditingEntryId(null);
    setError("");
    setFormData({
      name: activity.name,
      duration: 30,
      calories: 30 * activity.rate,
    });
    setShowForm(true);
  };

  const handleEditStart = (activity: ActivityEntry) => {
    setEditingEntryId(activity.documentId || activity.id);
    setError("");
    setFormData({
      name: activity.name,
      duration: activity.duration,
      calories: activity.calories,
    });
    setShowForm(true);
  };

  const handleDurationChange = (val: string | number) => {
    const duration = Number(val);
    const activity = quickActivities.find((a) => a.name === formData.name);

    let calories = formData.calories;
    if (activity && Number.isFinite(duration)) {
      calories = Math.max(0, Math.round(duration * activity.rate));
    }

    setFormData({ ...formData, duration, calories });
  };

  const handleDelete = async (idOrDocId: string | number) => {
    try {
      const confirmed = window.confirm(
        "Are you sure you want to delete this activity?",
      );
      if (!confirmed) return;

      await api.delete(`/api/activity-logs/${idOrDocId}`);

      setAllActivityLogs((prev) =>
        prev.filter(
          (a) =>
            a.documentId !== idOrDocId && String(a.id) !== String(idOrDocId),
        ),
      );
      if (editingEntryId === idOrDocId) {
        resetForm();
      }
      toast.success("Activity deleted successfully");
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Failed to delete activity"));
    }
  };

  return (
    <div className="page-container">
      <TopBar
        searchPlaceholder="Search activities..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3.5">
          <div>
            <h1 className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
              Activity Log
            </h1>
            <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
              Track workouts, active minutes &amp; calories burned
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-full bg-[#FFF9F2] dark:bg-[#231B18] p-1 border border-[#E5D6C3] dark:border-[#3A2D28]">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "week", label: "This Week" },
                  { id: "month", label: "This Month" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriod(tab.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    period === tab.id
                      ? "bg-[#590907] text-white shadow-xs"
                      : "text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#29231F] dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <Button
              className="rounded-full"
              onClick={() => {
                setEditingEntryId(null);
                setError("");
                setFormData({ name: "", duration: 0, calories: 0 });
                setShowForm(true);
              }}
            >
              <PlusIcon className="size-4" />
              Add Activity
            </Button>
          </div>
        </div>

        {/* 3 Tinted Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="ft-kpi-peach p-5 flex items-center gap-4">
            <div className="size-11 rounded-2xl bg-[#FFF9F2] dark:bg-[#3A251D] flex items-center justify-center shrink-0 shadow-xs">
              <ClockIcon className="size-5 text-[#590907] dark:text-[#F4B4A8]" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#6E6259] dark:text-[#B9ADA2]">
                Duration
              </p>
              <p className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                {totalMinutes} min
              </p>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                {periodActivities.length} session(s)
              </p>
            </div>
          </div>

          <div className="ft-kpi-rose p-5 flex items-center gap-4">
            <div className="size-11 rounded-2xl bg-[#FFF9F2] dark:bg-[#3B2326] flex items-center justify-center shrink-0 shadow-xs">
              <FlameIcon className="size-5 text-[#D97724] dark:text-[#FBBF24]" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#6E6259] dark:text-[#B9ADA2]">
                Calories Burned
              </p>
              <p className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                {totalCalories.toLocaleString()} kcal
              </p>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                Selected period total
              </p>
            </div>
          </div>

          <div className="ft-kpi-sage p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-[#FFF9F2] dark:bg-[#233A2C] flex items-center justify-center shrink-0 shadow-xs">
                  <TrophyIcon className="size-5 text-[#3D9A6B] dark:text-[#6EE7B7]" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#6E6259] dark:text-[#B9ADA2]">
                    Daily Burn Goal
                  </p>
                  <p className="text-lg font-bold text-[#29231F] dark:text-[#F8F1E5]">
                    {todayBurned} / {dailyBurnTarget} kcal
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-[#2E7D54] dark:text-[#6EE7B7]">
                {burnGoalPct}%
              </span>
            </div>
            <ProgressBar value={todayBurned} max={dailyBurnTarget} />
          </div>
        </div>

        {/* Weekly Activity Comparison Chart */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                Weekly Activity
              </h2>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                Active minutes: This Week vs Last Week (UTC)
              </p>
            </div>
          </div>

          <div className="w-full h-[220px] mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklyTrendData}
                margin={{ top: 10, right: 10, left: -24, bottom: 0 }}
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
                  tick={{ fill: isDark ? "#B9ADA2" : "#6E6259", fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? "#B9ADA2" : "#6E6259", fontSize: 12 }}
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
                  wrapperStyle={{ paddingTop: "8px", fontSize: "12px" }}
                />
                <Bar
                  dataKey="ThisWeek"
                  name="This Week (min)"
                  fill={isDark ? "#C85A50" : "#590907"}
                  radius={[6, 6, 0, 0]}
                  barSize={14}
                />
                <Bar
                  dataKey="LastWeek"
                  name="Last Week (min)"
                  fill={isDark ? "#6B4243" : "#EAD0D0"}
                  radius={[6, 6, 0, 0]}
                  barSize={14}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Quick Activity Circular Selector Strip */}
        <Card>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
              Quick Activity
            </h2>
            <span className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
              Tap an activity to estimate calories burned
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3">
            {quickActivities.map((activity) => {
              const cfg = ACTIVITY_ICON_MAP[activity.name] || {
                icon: ActivityIcon,
                bg: "bg-[#F8F1E5] dark:bg-[#1B1412]",
                color: "text-[#590907]",
              };
              const Icon = cfg.icon;
              const isSelected = showForm && formData.name === activity.name;

              return (
                <button
                  key={activity.name}
                  type="button"
                  onClick={() => handleQuickAdd(activity)}
                  className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#590907]/10 dark:bg-[#590907]/30 border-[#590907] dark:border-[#C85A50] ring-1 ring-[#590907]/40"
                      : "bg-[#F8F1E5]/70 dark:bg-[#1B1412] border-[#EFE3D5] dark:border-[#3A2D28] hover:border-[#590907]/60 dark:hover:border-[#C85A50]"
                  }`}
                >
                  <div
                    className={`size-10 rounded-full ${cfg.bg} flex items-center justify-center`}
                  >
                    <Icon className={`size-4.5 ${cfg.color}`} />
                  </div>
                  <span className="text-xs font-semibold text-[#29231F] dark:text-[#F8F1E5] text-center leading-tight">
                    {activity.name}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Add / Edit Activity Form */}
        {showForm && (
          <Card className="border-2 border-[#590907]/30 dark:border-[#C85A50]/40">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                {editingEntryId !== null ? "Edit Activity" : "New Activity"}
              </h3>
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#590907] dark:hover:text-[#F4B4A8] cursor-pointer"
              >
                Close
              </button>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Activity Name"
                  placeholder="e.g., Morning Run"
                  required
                  value={formData.name}
                  onChange={(v) =>
                    setFormData({ ...formData, name: v.toString() })
                  }
                />

                <Input
                  label="Duration (min)"
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={formData.duration}
                  onChange={handleDurationChange}
                />

                <Input
                  label="Calories Burned (kcal)"
                  type="number"
                  min={0}
                  max={10000}
                  required
                  value={formData.calories}
                  onChange={(v) =>
                    setFormData({ ...formData, calories: Number(v) })
                  }
                />
              </div>

              {error && (
                <p className="text-red-600 dark:text-red-400 text-sm">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetForm}
                  disabled={isSaving}
                >
                  Cancel
                </Button>

                <Button type="submit" disabled={isSaving}>
                  {isSaving
                    ? "Saving..."
                    : editingEntryId !== null
                      ? "Save Changes"
                      : "Add Activity"}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* Activity History List */}
        {!isUserFetched ? (
          <Card className="py-14 flex flex-col items-center justify-center gap-3 text-[#6E6259] dark:text-[#B9ADA2]">
            <Loader2Icon className="size-7 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
            <p className="text-sm">Loading activity logs...</p>
          </Card>
        ) : activities.length === 0 ? (
          <Card className="text-center py-12 space-y-3">
            <div className="size-14 rounded-2xl bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] flex items-center justify-center mx-auto">
              <DumbbellIcon className="size-7 text-[#8C6D59]" />
            </div>
            <div>
              <h3 className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                {searchQuery.trim()
                  ? "No Matching Activities"
                  : period === "today"
                    ? "No Activities Logged Today"
                    : "No Activities in This Period"}
              </h3>
              <p className="text-[#6E6259] dark:text-[#B9ADA2] text-xs mt-1">
                {searchQuery.trim()
                  ? "Try clearing your search filter."
                  : "Pick a quick activity above or log a custom workout to track active minutes."}
              </p>
            </div>
            {!searchQuery.trim() && (
              <div className="pt-1 flex justify-center">
                <Button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="px-4 py-2 text-xs"
                >
                  <PlusIcon className="size-4" />
                  Log Workout
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <Card>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  Activity History
                </h3>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                  {activities.length} workout(s) recorded
                </p>
              </div>
              <span className="text-sm font-semibold text-[#590907] dark:text-[#F4B4A8]">
                {totalMinutes} min total
              </span>
            </div>

            <div className="space-y-2.5">
              {activities.map((activity) => {
                const cfg = ACTIVITY_ICON_MAP[activity.name] || {
                  icon: ActivityIcon,
                  bg: "bg-[#DCE8DC] dark:bg-[#1A2E23]",
                  color: "text-[#3D9A6B] dark:text-[#6EE7B7]",
                };
                const Icon = cfg.icon;

                return (
                  <div
                    key={activity.documentId || activity.id}
                    className="activity-entry-item gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`size-10 rounded-full ${cfg.bg} flex items-center justify-center shrink-0`}
                      >
                        <Icon className={`size-4.5 ${cfg.color}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5] truncate">
                          {activity.name}
                        </p>
                        <p className="text-xs text-[#6E6259] dark:text-[#A89B90] mt-0.5">
                          {activity.duration} min ·{" "}
                          <span className="text-[#D97724] font-medium">
                            {activity.calories} kcal
                          </span>
                          {activity.createdAt
                            ? ` · ${new Date(activity.createdAt).toLocaleString(
                                [],
                                {
                                  ...(period === "today"
                                    ? {}
                                    : { month: "short", day: "numeric" }),
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditStart(activity)}
                        aria-label={`Edit ${activity.name}`}
                        className="p-2 text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#590907] dark:hover:text-[#F4B4A8] hover:bg-[#EFE3D5]/70 dark:hover:bg-[#2D231E] rounded-lg transition-colors cursor-pointer"
                      >
                        <PencilIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDelete(activity.documentId || activity.id)
                        }
                        aria-label={`Delete ${activity.name}`}
                        className="p-2 text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-900/35 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2Icon className="size-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};

export default ActivityLog;

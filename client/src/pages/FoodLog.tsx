import React, { useMemo, useRef, useState } from "react";
import {
  CameraIcon,
  DropletIcon,
  FlameIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  SparkleIcon,
  Trash2Icon,
  UtensilsCrossedIcon,
  WheatIcon,
} from "lucide-react";
import toast from "react-hot-toast";

import { useAppContext } from "../context/AppContext";
import type { FoodEntry, FormData } from "../types";
import TopBar from "../components/TopBar";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import Select from "../components/ui/Select";
import ProgressBar from "../components/ui/ProgressBar";
import {
  computeMacroTargets,
  type DatePeriod,
  formatEntryMacros,
  isDateWithinPeriod,
  mealColors,
  mealIcons,
  mealTypeOptions,
  quickActivitiesFoodLog,
  roundMacro,
  sumMacros,
} from "../assets/assets";
import api, { getApiErrorMessage } from "../configs/api";

const FoodLog = () => {
  const { user, isUserFetched, allFoodLogs, setAllFoodLogs } = useAppContext();

  const [period, setPeriod] = useState<DatePeriod>("today");
  const [searchQuery, setSearchQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | number | null>(
    null,
  );
  const [formData, setFormData] = useState<FormData>({
    name: "",
    calories: 0,
    mealType: "",
  });
  const [macroInputs, setMacroInputs] = useState({
    protein: "",
    carbs: "",
    fat: "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const today = new Date().toISOString().split("T")[0];

  const periodEntries = useMemo(
    () =>
      allFoodLogs.filter((entry: FoodEntry) =>
        isDateWithinPeriod(entry.createdAt, period, today),
      ),
    [allFoodLogs, period, today],
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return periodEntries;
    return periodEntries.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.mealType.toLowerCase().includes(q),
    );
  }, [periodEntries, searchQuery]);

  const todayEntries = useMemo(
    () =>
      allFoodLogs.filter(
        (entry: FoodEntry) => entry.createdAt?.split("T")[0] === today,
      ),
    [allFoodLogs, today],
  );

  const periodCalories = periodEntries.reduce((sum, e) => sum + e.calories, 0);
  const periodMacros = sumMacros(periodEntries);

  const todayCalories = todayEntries.reduce((sum, e) => sum + e.calories, 0);
  const todayMacros = sumMacros(todayEntries);

  const calorieTarget = user?.dailyCalorieIntake || 2000;
  const macroTargets = computeMacroTargets(user);
  const todayCaloriePct =
    calorieTarget > 0 ? Math.round((todayCalories / calorieTarget) * 100) : 0;

  const resetForm = () => {
    setFormData({ name: "", calories: 0, mealType: "" });
    setMacroInputs({ protein: "", carbs: "", fat: "" });
    setEditingEntryId(null);
    setShowForm(false);
  };

  const parseOptionalMacroInput = (
    rawValue: string,
    label: string,
  ): { valid: boolean; value: number | null } => {
    const trimmed = rawValue.trim();
    if (!trimmed) return { valid: true, value: null };
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 2000) {
      toast.error(`${label} must be between 0 and 2000 grams`);
      return { valid: false, value: null };
    }
    return { valid: true, value: roundMacro(parsed) };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !formData.name.trim() ||
      !formData.calories ||
      formData.calories <= 0 ||
      !formData.mealType
    ) {
      return toast.error("Please enter valid food name, calories, and meal type");
    }

    const proteinParsed = parseOptionalMacroInput(macroInputs.protein, "Protein");
    if (!proteinParsed.valid) return;
    const carbsParsed = parseOptionalMacroInput(macroInputs.carbs, "Carbs");
    if (!carbsParsed.valid) return;
    const fatParsed = parseOptionalMacroInput(macroInputs.fat, "Fat");
    if (!fatParsed.valid) return;

    const payload: FormData = {
      ...formData,
      name: formData.name.trim(),
      ...(editingEntryId !== null
        ? {
            protein: proteinParsed.value,
            carbs: carbsParsed.value,
            fat: fatParsed.value,
          }
        : {
            ...(proteinParsed.value !== null
              ? { protein: proteinParsed.value }
              : {}),
            ...(carbsParsed.value !== null ? { carbs: carbsParsed.value } : {}),
            ...(fatParsed.value !== null ? { fat: fatParsed.value } : {}),
          }),
    };

    setIsSaving(true);
    try {
      if (editingEntryId !== null) {
        const { data } = await api.put(
          `/api/food-logs/${editingEntryId}`,
          payload,
        );
        setAllFoodLogs((prev) =>
          prev.map((item) =>
            item.documentId === editingEntryId ||
            String(item.id) === String(editingEntryId)
              ? data
              : item,
          ),
        );
        toast.success("Food entry updated successfully");
      } else {
        const { data } = await api.post("/api/food-logs", payload);
        setAllFoodLogs((prev) => [...prev, data]);
        toast.success("Food entry added successfully");
      }
      resetForm();
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save food entry"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditStart = (entry: FoodEntry) => {
    setEditingEntryId(entry.documentId || entry.id);
    setFormData({
      name: entry.name,
      calories: entry.calories,
      mealType: entry.mealType,
    });
    setMacroInputs({
      protein: entry.protein != null ? String(entry.protein) : "",
      carbs: entry.carbs != null ? String(entry.carbs) : "",
      fat: entry.fat != null ? String(entry.fat) : "",
    });
    setShowForm(true);
  };

  const handleDelete = async (idOrDocId?: string | number) => {
    try {
      if (!idOrDocId) {
        return toast.error("Document id not found");
      }

      const confirmDelete = window.confirm(
        "Are you sure you want to delete this entry?",
      );
      if (!confirmDelete) return;

      await api.delete(`/api/food-logs/${idOrDocId}`);

      setAllFoodLogs((prev) =>
        prev.filter(
          (e) =>
            e.documentId !== idOrDocId && String(e.id) !== String(idOrDocId),
        ),
      );

      if (editingEntryId === idOrDocId) {
        resetForm();
      }
      toast.success("Entry deleted successfully");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to delete entry"));
    }
  };

  const groupedEntries: Record<
    "breakfast" | "lunch" | "dinner" | "snack",
    FoodEntry[]
  > = filteredEntries.reduce(
    (acc, entry) => {
      if (!acc[entry.mealType]) acc[entry.mealType] = [];
      acc[entry.mealType].push(entry);
      return acc;
    },
    {} as Record<"breakfast" | "lunch" | "dinner" | "snack", FoodEntry[]>,
  );

  const handleQuickAdd = (mealType: string) => {
    setEditingEntryId(null);
    setFormData({ name: "", calories: 0, mealType });
    setMacroInputs({ protein: "", carbs: "", fat: "" });
    setShowForm(true);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);

    const imageData = new FormData();
    imageData.append("image", file);

    try {
      const { data } = await api.post("/api/image-analysis", imageData);
      const result = data.result;

      let mealType = "";
      const hour = new Date().getHours();

      if (hour >= 0 && hour < 12) {
        mealType = "breakfast";
      } else if (hour >= 12 && hour < 16) {
        mealType = "lunch";
      } else if (hour >= 16 && hour < 18) {
        mealType = "snack";
      } else {
        mealType = "dinner";
      }

      if (!mealType || !result?.name || !result?.calories) {
        return toast.error("Could not extract valid meal details from image");
      }

      const sanitizeAiMacro = (raw: unknown): number | null =>
        typeof raw === "number" &&
        Number.isFinite(raw) &&
        raw >= 0 &&
        raw <= 2000
          ? roundMacro(raw)
          : null;

      const aiProtein = sanitizeAiMacro(result?.protein);
      const aiCarbs = sanitizeAiMacro(result?.carbs);
      const aiFat = sanitizeAiMacro(result?.fat);

      const { data: newEntry } = await api.post("/api/food-logs", {
        name: result.name,
        calories: result.calories,
        mealType,
        ...(aiProtein !== null ? { protein: aiProtein } : {}),
        ...(aiCarbs !== null ? { carbs: aiCarbs } : {}),
        ...(aiFat !== null ? { fat: aiFat } : {}),
      });

      setAllFoodLogs((prev) => [...prev, newEntry]);
      const macroText = formatEntryMacros(newEntry);
      toast.success(
        macroText
          ? `Added ${result.name} (${result.calories} kcal · ${macroText})`
          : `Added ${result.name} (${result.calories} kcal)`,
      );
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to analyze food image"));
    } finally {
      setLoading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  };

  const kpiCards = [
    {
      label: "Calories",
      value: `${periodCalories.toLocaleString()}`,
      targetSub: `/ ${calorieTarget.toLocaleString()} kcal`,
      cardClass: "ft-kpi-peach",
      icon: FlameIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3A251D]",
      iconColor: "text-[#D97724] dark:text-[#FBBF24]",
    },
    {
      label: "Protein",
      value: `${periodMacros.protein} g`,
      targetSub: `/ ${macroTargets.protein} g`,
      cardClass: "ft-kpi-sage",
      icon: DropletIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#233A2C]",
      iconColor: "text-[#3D9A6B] dark:text-[#6EE7B7]",
    },
    {
      label: "Carbs",
      value: `${periodMacros.carbs} g`,
      targetSub: `/ ${macroTargets.carbs} g`,
      cardClass: "ft-kpi-orange",
      icon: WheatIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3D2B1B]",
      iconColor: "text-[#D97724] dark:text-[#F59E0B]",
    },
    {
      label: "Fat",
      value: `${periodMacros.fat} g`,
      targetSub: `/ ${macroTargets.fat} g`,
      cardClass: "ft-kpi-rose",
      icon: SparkleIcon,
      iconBg: "bg-[#FFF9F2] dark:bg-[#3B2326]",
      iconColor: "text-[#590907] dark:text-[#F4B4A8]",
    },
  ];

  return (
    <div className="page-container">
      <TopBar
        searchPlaceholder="Search foods or meal types..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Page Header Row: Period Switcher + Add Food */}
        <div className="flex flex-wrap items-center justify-between gap-3.5">
          <div>
            <h1 className="text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
              Food Log
            </h1>
            <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
              Track daily meals, calories &amp; macronutrients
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
                setFormData({ name: "", calories: 0, mealType: "" });
                setMacroInputs({ protein: "", carbs: "", fat: "" });
                setShowForm(true);
              }}
            >
              <PlusIcon className="size-4" />
              Add Food
            </Button>
          </div>
        </div>

        {/* 4 Accent Macro KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {kpiCards.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className={`${item.cardClass} p-4 sm:p-5`}>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs sm:text-sm font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                    {item.label}
                  </span>
                  <div
                    className={`size-8 rounded-xl ${item.iconBg} flex items-center justify-center shrink-0`}
                  >
                    <Icon className={`size-4 ${item.iconColor}`} />
                  </div>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                  {item.value}
                </p>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
                  {item.targetSub}
                </p>
              </div>
            );
          })}
        </div>

        {/* Daily Progress Bar Card */}
        <Card>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                Daily Progress
              </h2>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                Today: {todayCalories.toLocaleString()} /{" "}
                {calorieTarget.toLocaleString()} kcal ·{" "}
                {todayEntries.length} meal(s)
              </p>
            </div>
            <span className="text-base font-bold text-[#3D9A6B] dark:text-[#6EE7B7]">
              {todayCaloriePct}%
            </span>
          </div>

          <ProgressBar
            value={todayCalories}
            max={calorieTarget}
            fillClassName="bg-[#3D9A6B]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-3 border-t border-[#EFE3D5] dark:border-[#3A2D28]">
            {[
              {
                label: "Protein",
                val: todayMacros.protein,
                max: macroTargets.protein,
                fill: "bg-[#3D9A6B]",
              },
              {
                label: "Carbs",
                val: todayMacros.carbs,
                max: macroTargets.carbs,
                fill: "bg-[#D97724]",
              },
              {
                label: "Fat",
                val: todayMacros.fat,
                max: macroTargets.fat,
                fill: "bg-[#590907] dark:bg-[#C85A50]",
              },
            ].map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#29231F] dark:text-[#F8F1E5]">
                    {bar.label}
                  </span>
                  <span className="text-[#6E6259] dark:text-[#B9ADA2] font-semibold">
                    {bar.val}g / {bar.max}g
                  </span>
                </div>
                <ProgressBar
                  value={bar.val}
                  max={bar.max}
                  fillClassName={bar.fill}
                />
              </div>
            ))}
          </div>
        </Card>

        {/* Middle 2-Column Interactive Row: Snap Your Meal + Quick Add */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {/* Snap Your Meal */}
          <Card className="flex flex-col items-center justify-between text-center bg-gradient-to-br from-[#FFF9F2] to-[#F5D9CB]/35 dark:from-[#231B18] dark:to-[#2C1F1B]">
            <div className="space-y-2.5 py-2">
              <div className="size-12 rounded-2xl bg-[#590907] text-white flex items-center justify-center mx-auto shadow-sm">
                {loading ? (
                  <Loader2Icon className="size-6 animate-spin" />
                ) : (
                  <CameraIcon className="size-6" />
                )}
              </div>
              <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                {loading ? "Analyzing Meal..." : "Snap Your Meal"}
              </h3>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] max-w-xs mx-auto">
                Upload a meal photo for Gemini 2.5 Flash AI calorie &amp; macro
                estimation
              </p>
            </div>

            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={loading}
              className="w-full mt-3"
            >
              <SparkleIcon className="size-4" />
              {loading ? "Analyzing Image..." : "Upload Image"}
            </Button>

            <input
              onChange={handleImageChange}
              type="file"
              accept="image/*"
              hidden
              ref={inputRef}
            />
          </Card>

          {/* Quick Add Meal Type */}
          <Card>
            <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5] mb-3">
              Quick Add
            </h3>
            <div className="space-y-2">
              {quickActivitiesFoodLog.map((activity) => (
                <button
                  key={activity.name}
                  type="button"
                  onClick={() => handleQuickAdd(activity.name)}
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F8F1E5]/85 dark:bg-[#1B1412] border border-[#E5D6C3] dark:border-[#3A2D28] hover:border-[#590907] dark:hover:border-[#C85A50] text-sm font-medium capitalize text-[#29231F] dark:text-[#F8F1E5] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="text-base">{activity.emoji}</span>
                    <span>{activity.name}</span>
                  </span>
                  <PlusIcon className="size-4 text-[#590907] dark:text-[#F4B4A8]" />
                </button>
              ))}
            </div>
          </Card>
        </div>

        {/* Manual Add / Edit Food Form */}
        {showForm && (
          <Card className="border-2 border-[#590907]/30 dark:border-[#C85A50]/40">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                {editingEntryId !== null ? "Edit Food Entry" : "New Food Entry"}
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
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Input
                  label="Food Name"
                  placeholder="e.g., Quinoa Salad"
                  value={formData.name}
                  onChange={(v) =>
                    setFormData({ ...formData, name: v.toString() })
                  }
                  required
                />

                <Input
                  label="Calories (kcal)"
                  type="number"
                  placeholder="e.g., 420"
                  value={formData.calories}
                  onChange={(v) =>
                    setFormData({ ...formData, calories: Number(v) })
                  }
                  required
                  min={1}
                />

                <Select
                  label="Meal Type"
                  value={formData.mealType}
                  onChange={(v) =>
                    setFormData({ ...formData, mealType: v.toString() })
                  }
                  options={mealTypeOptions}
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: "protein", label: "Protein (g)", placeholder: "25" },
                  { key: "carbs", label: "Carbs (g)", placeholder: "45" },
                  { key: "fat", label: "Fat (g)", placeholder: "12" },
                ].map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#29231F] dark:text-[#D5C9BE]">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={2000}
                      placeholder={field.placeholder}
                      value={macroInputs[field.key as keyof typeof macroInputs]}
                      onChange={(e) =>
                        setMacroInputs((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-[#E5D6C3] dark:border-[#44352F] bg-[#FFF9F2] dark:bg-[#1B1412] text-[#29231F] dark:text-[#F8F1E5] placeholder-[#8C7B6E] dark:placeholder-[#8F8175] text-sm focus:outline-none focus:ring-2 focus:ring-[#590907] dark:focus:ring-[#C85A50] focus:border-transparent transition-all duration-200"
                    />
                  </div>
                ))}
              </div>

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
                      : "Add Entry"}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* Meal Details Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-bold text-[#29231F] dark:text-[#F8F1E5]">
              Meal Details
            </h2>
            <span className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
              {filteredEntries.length} item(s)
            </span>
          </div>

          {!isUserFetched ? (
            <Card className="py-16 flex flex-col items-center justify-center gap-3 text-[#6E6259] dark:text-[#B9ADA2]">
              <Loader2Icon className="size-7 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
              <p className="text-sm">Loading food logs...</p>
            </Card>
          ) : filteredEntries.length === 0 ? (
            <Card className="text-center py-12 space-y-3">
              <div className="size-14 rounded-2xl bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] flex items-center justify-center mx-auto">
                <UtensilsCrossedIcon className="size-7 text-[#8C6D59]" />
              </div>
              <div>
                <h3 className="font-semibold text-[#29231F] dark:text-[#F8F1E5]">
                  {searchQuery.trim()
                    ? "No Matching Food Entries"
                    : period === "today"
                      ? "No Food Logged Today"
                      : "No Food Entries in This Period"}
                </h3>
                <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  {searchQuery.trim()
                    ? "Try a different search keyword or clear the filter."
                    : "Add a meal manually or snap a photo with Gemini AI to track calories and macros."}
                </p>
              </div>
              {!searchQuery.trim() && (
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="px-4 py-2 text-xs"
                  >
                    <PlusIcon className="size-4" />
                    Add Meal
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => inputRef.current?.click()}
                    disabled={loading}
                    className="px-4 py-2 text-xs"
                  >
                    <CameraIcon className="size-4" />
                    AI Food Snap
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {(["breakfast", "lunch", "dinner", "snack"] as const).map(
                (mealTypeKey) => {
                  const mealEntries = groupedEntries[mealTypeKey];
                  if (!mealEntries || mealEntries.length === 0) return null;

                  const MealIcon = mealIcons[mealTypeKey];
                  const mealCalories = mealEntries.reduce(
                    (sum, e) => sum + e.calories,
                    0,
                  );
                  const mealMacros = sumMacros(mealEntries);

                  return (
                    <Card key={mealTypeKey}>
                      <div className="flex flex-wrap justify-between items-start mb-3.5 gap-2">
                        <div className="flex gap-3 items-center">
                          <div
                            className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${mealColors[mealTypeKey]}`}
                          >
                            <MealIcon className="size-5" />
                          </div>
                          <div>
                            <h3 className="capitalize font-bold text-[#29231F] dark:text-[#F8F1E5]">
                              {mealTypeKey}
                            </h3>
                            <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                              {mealEntries.length} item(s)
                            </p>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="font-bold text-[#29231F] dark:text-[#F8F1E5]">
                            {mealCalories} kcal
                          </p>
                          <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                            {mealMacros.hasAnyMacros
                              ? `P ${mealMacros.protein}g · C ${mealMacros.carbs}g · F ${mealMacros.fat}g`
                              : "Macros not logged"}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {mealEntries.map((entry) => {
                          const entryMacros = formatEntryMacros(entry);
                          const timeLabel = entry.createdAt
                            ? new Date(entry.createdAt).toLocaleString([], {
                                ...(period === "today"
                                  ? {}
                                  : { month: "short", day: "numeric" }),
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "";

                          return (
                            <div
                              key={entry.documentId || entry.id}
                              className="food-entry-item gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${mealColors[mealTypeKey]}`}
                                >
                                  <MealIcon className="size-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5] truncate">
                                    {entry.name}
                                  </p>
                                  <p className="text-xs text-[#6E6259] dark:text-[#A89B90] mt-0.5 truncate">
                                    {entry.calories} kcal
                                    {entryMacros ? ` · ${entryMacros}` : ""}
                                    {timeLabel ? ` · ${timeLabel}` : ""}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleEditStart(entry)}
                                  aria-label={`Edit ${entry.name}`}
                                  className="p-2 text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#590907] dark:hover:text-[#F4B4A8] hover:bg-[#EFE3D5]/70 dark:hover:bg-[#2D231E] rounded-lg transition-colors cursor-pointer"
                                  type="button"
                                >
                                  <PencilIcon className="size-4" />
                                </button>
                                <button
                                  onClick={() =>
                                    handleDelete(entry.documentId || entry.id)
                                  }
                                  aria-label={`Delete ${entry.name}`}
                                  className="p-2 text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-900/35 rounded-lg transition-colors cursor-pointer"
                                  type="button"
                                >
                                  <Trash2Icon className="size-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  );
                },
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FoodLog;

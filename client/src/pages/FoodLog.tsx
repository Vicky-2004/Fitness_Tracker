import React, { useEffect, useRef, useState } from "react";
import { useAppContext } from "../context/AppContext";
import type { FoodEntry, FormData } from "../types";
import Card from "../components/ui/Card";
import {
  mealColors,
  mealIcons,
  mealTypeOptions,
  quickActivitiesFoodLog,
} from "../assets/assets";
import Button from "../components/ui/Button";
import {
  PlusIcon,
  SparkleIcon,
  Trash2Icon,
  UtensilsCrossedIcon,
} from "lucide-react";
import Input from "../components/ui/Input";
import Select from "../components/ui/Select";
import toast from "react-hot-toast";
import api, { getApiErrorMessage } from "../configs/api";

const FoodLog = () => {
  const { allFoodLogs, setAllFoodLogs } = useAppContext();

  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    name: "",
    calories: 0,
    mealType: "",
  });
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const today = new Date().toISOString().split("T")[0];

  const loadEntries = () => {
    const todaysEntries = allFoodLogs.filter(
      (e: FoodEntry) => e.createdAt?.split("T")[0] === today,
    );
    setEntries(todaysEntries);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !formData.name.trim() ||
      !formData.calories ||
      formData.calories <= 0 ||
      !formData.mealType
    ) {
      return toast.error("Please enter valid data");
    }

    try {
      const { data } = await api.post("/api/food-logs", formData);
      setAllFoodLogs((prev) => [...prev, data]);
      setFormData({ name: "", calories: 0, mealType: "" });
      setShowForm(false);
      toast.success("Food entry added successfully");
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to add food entry"));
    }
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
      setEntries((prev) =>
        prev.filter(
          (e) =>
            e.documentId !== idOrDocId && String(e.id) !== String(idOrDocId),
        ),
      );

      toast.success("Entry deleted successfully");
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to delete entry"));
    }
  };

  const totalCalories = entries.reduce((sum, e) => sum + e.calories, 0);

  const groupedEntries: Record<
    "breakfast" | "lunch" | "dinner" | "snack",
    FoodEntry[]
  > = entries.reduce(
    (acc, entry) => {
      if (!acc[entry.mealType]) acc[entry.mealType] = [];
      acc[entry.mealType].push(entry);
      return acc;
    },
    {} as Record<"breakfast" | "lunch" | "dinner" | "snack", FoodEntry[]>,
  );

  const handleQuickAdd = (activityName: string) => {
    setFormData({ ...formData, mealType: activityName });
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
      } else if (hour >= 18 && hour < 24) {
        mealType = "dinner";
      }

      if (!mealType || !result?.name || !result?.calories) {
        return toast.error("Missing data");
      }

      const { data: newEntry } = await api.post("/api/food-logs", {
        name: result.name,
        calories: result.calories,
        mealType,
      });

      setAllFoodLogs((prev) => [...prev, newEntry]);
      toast.success(`Added ${result.name} (${result.calories} kcal)`);
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to analyze food image"));
    } finally {
      setLoading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  };

  useEffect(() => {
    loadEntries();
  }, [allFoodLogs]);

  return (
    <div className="page-container">
      <div className="page-header">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-white">
              Food Log
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
              Track your daily intake
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Today's Total
            </p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {totalCalories} kcal
            </p>
          </div>
        </div>
      </div>

      <div className="page-content-grid grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <Card>
            <h3 className="font-semibold text-slate-700 dark:text-slate-200 mb-3">
              Quick Add
            </h3>
            <div className="flex flex-wrap gap-2">
              {quickActivitiesFoodLog.map((activity) => (
                <button
                  onClick={() => handleQuickAdd(activity.name)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl text-sm font-medium"
                  key={activity.name}
                  type="button"
                >
                  {activity.emoji} {activity.name}
                </button>
              ))}
            </div>
          </Card>

          <Button className="w-full" onClick={() => setShowForm(true)}>
            <PlusIcon className="size-5" />
            Add Food Entry
          </Button>

          <Button
            className="w-full"
            onClick={() => inputRef.current?.click()}
            disabled={loading}
          >
            <SparkleIcon className="size-5" />
            {loading ? "Analyzing Image..." : "AI Food Snap"}
          </Button>

          <input
            onChange={handleImageChange}
            type="file"
            accept="image/*"
            hidden
            ref={inputRef}
          />

          {showForm && (
            <Card>
              <form className="space-y-4" onSubmit={handleSubmit}>
                <Input
                  label="Food Name"
                  value={formData.name}
                  onChange={(v) =>
                    setFormData({ ...formData, name: v.toString() })
                  }
                  required
                />

                <Input
                  label="Calories"
                  type="number"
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

                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => setShowForm(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1">
                    Add Entry
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {entries.length === 0 ? (
            <Card className="text-center py-12">
              <UtensilsCrossedIcon className="mx-auto mb-4 size-8 text-slate-400" />
              <p>No Food Logged Today</p>
            </Card>
          ) : (
            ["breakfast", "lunch", "dinner", "snack"].map((mealType) => {
              const mealTypeKey = mealType as keyof typeof groupedEntries;
              if (!groupedEntries[mealTypeKey]) return null;

              const MealIcon = mealIcons[mealTypeKey];
              const mealCalories = groupedEntries[mealTypeKey].reduce(
                (sum, e) => sum + e.calories,
                0,
              );

              return (
                <Card key={mealType}>
                  <div className="flex justify-between mb-4">
                    <div className="flex gap-3 items-center">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${mealColors[mealTypeKey]}`}
                      >
                        <MealIcon className="size-5" />
                      </div>
                      <div>
                        <h3 className="capitalize font-semibold">{mealType}</h3>
                        <p className="text-sm">
                          {groupedEntries[mealTypeKey].length} items
                        </p>
                      </div>
                    </div>
                    <p className="font-semibold">{mealCalories} kcal</p>
                  </div>

                  <div className="space-y-2">
                    {groupedEntries[mealTypeKey].map((entry) => (
                      <div key={entry.id} className="food-entry-item">
                        <div>
                          <p>{entry.name}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span>{entry.calories} kcal</span>
                          <button
                            onClick={() =>
                              handleDelete(entry.documentId || entry.id)
                            }
                            className="p-2 text-red-500 hover:bg-red-100 rounded-lg"
                            type="button"
                          >
                            <Trash2Icon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default FoodLog;
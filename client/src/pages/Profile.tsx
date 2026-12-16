import { useEffect, useState } from "react";
import {
  CalendarIcon,
  DropletIcon,
  DumbbellIcon,
  FlameIcon,
  LogOutIcon,
  MoonIcon,
  PencilIcon,
  RulerIcon,
  ScaleIcon,
  SunIcon,
  TargetIcon,
  WheatIcon,
} from "lucide-react";
import toast from "react-hot-toast";

import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import TopBar from "../components/TopBar";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import Select from "../components/ui/Select";
import {
  computeMacroTargets,
  goalLabels,
  goalOptions,
} from "../assets/assets";
import api, { getApiErrorMessage } from "../configs/api";

interface EditableProfileState {
  age: number;
  weight: number;
  height: number;
  goal: "lose" | "maintain" | "gain";
  dailyCalorieIntake: number;
  dailyCalorieBurn: number;
  dailyProteinTarget: number;
  dailyCarbsTarget: number;
  dailyFatTarget: number;
}

const Profile = () => {
  const { user, logout, fetchUser, allFoodLogs, allActivityLogs } =
    useAppContext();
  const { theme, toggleTheme } = useTheme();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [formData, setFormData] = useState<EditableProfileState>({
    age: 0,
    weight: 0,
    height: 0,
    goal: "maintain",
    dailyCalorieIntake: 2000,
    dailyCalorieBurn: 400,
    dailyProteinTarget: 125,
    dailyCarbsTarget: 225,
    dailyFatTarget: 67,
  });

  useEffect(() => {
    (() => {
      if (user) {
        const targets = computeMacroTargets(user);
        setFormData({
          age: user.age || 0,
          weight: user.weight || 0,
          height: user.height || 0,
          goal: (user.goal || "maintain") as "lose" | "maintain" | "gain",
          dailyCalorieIntake: user.dailyCalorieIntake || 2000,
          dailyCalorieBurn: user.dailyCalorieBurn || 400,
          dailyProteinTarget: targets.protein,
          dailyCarbsTarget: targets.carbs,
          dailyFatTarget: targets.fat,
        });
      }
    })();
  }, [user]);

  const handleSave = async () => {
    setValidationError("");

    if (!Number.isFinite(formData.age) || formData.age < 13 || formData.age > 120) {
      const msg = "Age must be between 13 and 120 years";
      setValidationError(msg);
      return toast.error(msg);
    }
    if (
      !Number.isFinite(formData.weight) ||
      formData.weight < 20 ||
      formData.weight > 300
    ) {
      const msg = "Weight must be between 20 and 300 kg";
      setValidationError(msg);
      return toast.error(msg);
    }
    if (
      formData.height !== 0 &&
      (!Number.isFinite(formData.height) ||
        formData.height < 100 ||
        formData.height > 250)
    ) {
      const msg = "Height must be between 100 and 250 cm (or 0 to leave blank)";
      setValidationError(msg);
      return toast.error(msg);
    }
    if (
      !Number.isFinite(formData.dailyCalorieIntake) ||
      formData.dailyCalorieIntake < 100 ||
      formData.dailyCalorieIntake > 10000
    ) {
      const msg = "Daily calorie intake must be between 100 and 10,000 kcal";
      setValidationError(msg);
      return toast.error(msg);
    }
    if (
      !Number.isFinite(formData.dailyCalorieBurn) ||
      formData.dailyCalorieBurn < 50 ||
      formData.dailyCalorieBurn > 5000
    ) {
      const msg = "Daily calorie burn must be between 50 and 5,000 kcal";
      setValidationError(msg);
      return toast.error(msg);
    }
    if (
      !Number.isFinite(formData.dailyProteinTarget) ||
      formData.dailyProteinTarget < 1 ||
      formData.dailyProteinTarget > 2000 ||
      !Number.isFinite(formData.dailyCarbsTarget) ||
      formData.dailyCarbsTarget < 1 ||
      formData.dailyCarbsTarget > 2000 ||
      !Number.isFinite(formData.dailyFatTarget) ||
      formData.dailyFatTarget < 1 ||
      formData.dailyFatTarget > 2000
    ) {
      const msg = "Macro targets must be between 1 and 2,000 grams";
      setValidationError(msg);
      return toast.error(msg);
    }

    setIsSaving(true);
    try {
      await api.put("/api/users/me", {
        ...formData,
        height: formData.height ? formData.height : null,
      });
      await fetchUser(user?.token || "");
      toast.success("Profile updated successfully");
      setIsEditing(false);
    } catch (error: unknown) {
      const msg = getApiErrorMessage(error, "Failed to update profile");
      setValidationError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const resetFormFromUser = () => {
    if (!user) return;
    const targets = computeMacroTargets(user);
    setValidationError("");
    setFormData({
      age: Number(user.age || 0),
      weight: Number(user.weight || 0),
      height: Number(user.height || 0),
      goal: (user.goal || "maintain") as "lose" | "maintain" | "gain",
      dailyCalorieIntake: user.dailyCalorieIntake || 2000,
      dailyCalorieBurn: user.dailyCalorieBurn || 400,
      dailyProteinTarget: targets.protein,
      dailyCarbsTarget: targets.carbs,
      dailyFatTarget: targets.fat,
    });
    setIsEditing(false);
  };

  if (!user) return null;

  const macroTargets = computeMacroTargets(user);
  const totalFoodEntries = allFoodLogs?.length || 0;
  const totalActivities = allActivityLogs?.length || 0;
  const userInitial = (user.username || "U").slice(0, 1).toUpperCase();

  return (
    <div className="page-container">
      <TopBar searchPlaceholder="Search settings or pages..." />

      <div className="profile-content">
        {/* Identity Hero Card */}
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="size-16 rounded-full bg-gradient-to-br from-[#590907] to-[#3D0808] text-[#FFF9F2] font-bold text-2xl flex items-center justify-center shadow-sm shrink-0 ring-4 ring-[#F5D9CB]/60 dark:ring-[#3A2D28]">
                {userInitial}
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5] truncate">
                  {user.username}
                </h1>
                <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2] truncate">
                  {user.email} · Fitness Enthusiast
                </p>
                <p className="text-[11px] text-[#8C7B6E] dark:text-[#9E9286] mt-0.5">
                  Member since{" "}
                  {user.createdAt
                    ? new Date(user.createdAt).toLocaleDateString()
                    : "recently"}
                </p>
              </div>
            </div>

            {!isEditing && (
              <Button
                onClick={() => setIsEditing(true)}
                className="rounded-full"
              >
                <PencilIcon className="size-4" />
                Edit Profile
              </Button>
            )}
          </div>
        </Card>

        {/* Two-Column Main Details & Daily Targets */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Left Column: Personal Info & Edit Form */}
          <Card>
            <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5] mb-4">
              Personal Details
            </h2>

            {isEditing ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    label="Age"
                    type="number"
                    value={formData.age}
                    onChange={(v) =>
                      setFormData({ ...formData, age: Number(v) })
                    }
                    min={13}
                    max={120}
                    required
                  />

                  <Input
                    label="Weight (kg)"
                    type="number"
                    step="0.1"
                    value={formData.weight}
                    onChange={(v) =>
                      setFormData({ ...formData, weight: Number(v) })
                    }
                    min={20}
                    max={300}
                    required
                  />

                  <Input
                    label="Height (cm)"
                    type="number"
                    value={formData.height}
                    onChange={(v) =>
                      setFormData({ ...formData, height: Number(v) })
                    }
                    min={0}
                    max={250}
                  />
                </div>

                <Select
                  label="Fitness Goal"
                  value={formData.goal}
                  onChange={(v) => {
                    const nextGoal = v as "lose" | "maintain" | "gain";
                    const recalculated = computeMacroTargets({
                      dailyCalorieIntake: formData.dailyCalorieIntake,
                      goal: nextGoal,
                    });
                    setFormData({
                      ...formData,
                      goal: nextGoal,
                      dailyProteinTarget: recalculated.protein,
                      dailyCarbsTarget: recalculated.carbs,
                      dailyFatTarget: recalculated.fat,
                    });
                  }}
                  options={goalOptions}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Daily Calorie Intake (kcal)"
                    type="number"
                    value={formData.dailyCalorieIntake}
                    onChange={(v) => {
                      const nextCalories = Number(v);
                      const nextMacros = computeMacroTargets({
                        dailyCalorieIntake: Number.isFinite(nextCalories)
                          ? nextCalories
                          : formData.dailyCalorieIntake,
                        goal: formData.goal,
                      });
                      setFormData({
                        ...formData,
                        dailyCalorieIntake: nextCalories,
                        dailyProteinTarget: nextMacros.protein,
                        dailyCarbsTarget: nextMacros.carbs,
                        dailyFatTarget: nextMacros.fat,
                      });
                    }}
                    min={100}
                    max={10000}
                    required
                  />

                  <Input
                    label="Daily Calorie Burn (kcal)"
                    type="number"
                    value={formData.dailyCalorieBurn}
                    onChange={(v) =>
                      setFormData({ ...formData, dailyCalorieBurn: Number(v) })
                    }
                    min={50}
                    max={5000}
                    required
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <Input
                    label="Protein (g)"
                    type="number"
                    value={formData.dailyProteinTarget}
                    onChange={(v) =>
                      setFormData({
                        ...formData,
                        dailyProteinTarget: Number(v),
                      })
                    }
                    min={1}
                    max={2000}
                  />
                  <Input
                    label="Carbs (g)"
                    type="number"
                    value={formData.dailyCarbsTarget}
                    onChange={(v) =>
                      setFormData({
                        ...formData,
                        dailyCarbsTarget: Number(v),
                      })
                    }
                    min={1}
                    max={2000}
                  />
                  <Input
                    label="Fat (g)"
                    type="number"
                    value={formData.dailyFatTarget}
                    onChange={(v) =>
                      setFormData({ ...formData, dailyFatTarget: Number(v) })
                    }
                    min={1}
                    max={2000}
                  />
                </div>

                {validationError && (
                  <p className="text-sm text-red-600 dark:text-red-400">
                    {validationError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={resetFormFromUser}
                    disabled={isSaving}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handleSave}
                    className="flex-1"
                    disabled={isSaving}
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="profile-info-row">
                  <span className="flex items-center gap-3 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <CalendarIcon className="size-4.5 text-[#590907] dark:text-[#F4B4A8]" />
                    Age
                  </span>
                  <span className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {user.age ? `${user.age} years` : "Not set"}
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-3 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <RulerIcon className="size-4.5 text-[#3D9A6B]" />
                    Height
                  </span>
                  <span className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {user.height ? `${user.height} cm` : "Not set"}
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-3 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <ScaleIcon className="size-4.5 text-[#D97724]" />
                    Weight
                  </span>
                  <span className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {user.weight ? `${user.weight} kg` : "Not set"}
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-3 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <TargetIcon className="size-4.5 text-[#590907] dark:text-[#F4B4A8]" />
                    Fitness Goal
                  </span>
                  <span className="font-semibold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {user.goal ? goalLabels[user.goal] : "Not set"}
                  </span>
                </div>
              </div>
            )}
          </Card>

          {/* Right Column: Daily Targets, Stats, Theme & Logout */}
          <div className="space-y-4">
            <Card>
              <h2 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5] mb-3.5">
                Daily Targets
              </h2>

              <div className="space-y-2.5">
                <div className="profile-info-row">
                  <span className="flex items-center gap-2.5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <FlameIcon className="size-4.5 text-[#D97724]" />
                    Calories
                  </span>
                  <span className="font-bold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {(user.dailyCalorieIntake || 2000).toLocaleString()} kcal
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-2.5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <DumbbellIcon className="size-4.5 text-[#3D9A6B]" />
                    Protein
                  </span>
                  <span className="font-bold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {macroTargets.protein} g
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-2.5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <WheatIcon className="size-4.5 text-[#D97724]" />
                    Carbs
                  </span>
                  <span className="font-bold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {macroTargets.carbs} g
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-2.5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <DropletIcon className="size-4.5 text-[#590907] dark:text-[#F4B4A8]" />
                    Fat
                  </span>
                  <span className="font-bold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {macroTargets.fat} g
                  </span>
                </div>

                <div className="profile-info-row">
                  <span className="flex items-center gap-2.5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                    <FlameIcon className="size-4.5 text-[#590907] dark:text-[#F4B4A8]" />
                    Calorie Burn Goal
                  </span>
                  <span className="font-bold text-sm text-[#29231F] dark:text-[#F8F1E5]">
                    {(user.dailyCalorieBurn || 400).toLocaleString()} kcal
                  </span>
                </div>
              </div>
            </Card>

            {/* All-Time Stats */}
            <div className="grid grid-cols-2 gap-3.5">
              <div className="ft-kpi-sage p-4 text-center">
                <p className="text-2xl font-bold text-[#246644] dark:text-[#6EE7B7]">
                  {totalFoodEntries}
                </p>
                <p className="text-xs font-medium text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  Total Food Logs
                </p>
              </div>
              <div className="ft-kpi-peach p-4 text-center">
                <p className="text-2xl font-bold text-[#590907] dark:text-[#F4B4A8]">
                  {totalActivities}
                </p>
                <p className="text-xs font-medium text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                  Total Activities
                </p>
              </div>
            </div>

            {/* Theme Preference & Logout Card */}
            <Card className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#29231F] dark:text-[#F8F1E5] mb-2.5">
                  Theme Preference
                </h3>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#E5D6C3] dark:border-[#3A2D28]">
                  <button
                    type="button"
                    onClick={() => theme !== "light" && toggleTheme()}
                    className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      theme === "light"
                        ? "bg-[#FFF9F2] text-[#590907] shadow-xs"
                        : "text-[#6E6259] dark:text-[#B9ADA2] hover:text-white"
                    }`}
                  >
                    <SunIcon className="size-4 text-[#D97724]" />
                    Light Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => theme !== "dark" && toggleTheme()}
                    className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      theme === "dark"
                        ? "bg-[#590907] text-white shadow-xs"
                        : "text-[#6E6259] hover:text-[#29231F]"
                    }`}
                  >
                    <MoonIcon className="size-4" />
                    Dark Mode
                  </button>
                </div>
              </div>

              <Button
                onClick={logout}
                className="w-full"
              >
                <LogOutIcon className="size-4" />
                Logout
              </Button>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;

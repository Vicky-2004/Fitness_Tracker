import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2Icon,
  CheckIcon,
  DumbbellIcon,
  MoonIcon,
  ScaleIcon,
  SunIcon,
  Target,
  User,
} from "lucide-react";
import { useState } from "react";
import toast, { Toaster } from "react-hot-toast";

import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import type { ProfileFormData } from "../types";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Slider from "../components/ui/Slider";
import {
  ageRanges,
  computeMacroTargets,
  goalLabels,
  goalOptions,
} from "../assets/assets";
import api, { getApiErrorMessage } from "../configs/api";

const Onboarding = () => {
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { user, setOnboardingCompleted, fetchUser } = useAppContext();
  const { theme, toggleTheme } = useTheme();

  const [formData, setFormData] = useState<ProfileFormData>({
    age: 0,
    weight: 0,
    height: 0,
    goal: "maintain",
    dailyCalorieIntake: 2000,
    dailyCalorieBurn: 400,
  });

  const totalSteps = 4;

  const updateField = (
    field: keyof ProfileFormData,
    value: string | number,
  ) => {
    setFormData({ ...formData, [field]: value });
  };

  const handleNext = async () => {
    if (step === 1) {
      if (
        !formData.age ||
        !Number.isFinite(Number(formData.age)) ||
        Number(formData.age) < 13 ||
        Number(formData.age) > 120
      ) {
        return toast.error("Please enter a valid age between 13 and 120");
      }
    }

    if (step === 2) {
      if (
        !formData.weight ||
        !Number.isFinite(Number(formData.weight)) ||
        Number(formData.weight) < 20 ||
        Number(formData.weight) > 300
      ) {
        return toast.error("Please enter your weight between 20 and 300 kg");
      }
      if (
        formData.height &&
        (!Number.isFinite(Number(formData.height)) ||
          Number(formData.height) < 100 ||
          Number(formData.height) > 250)
      ) {
        return toast.error(
          "Optional height must be between 100 and 250 cm (or leave blank)",
        );
      }
    }

    if (step < totalSteps) {
      setStep(step + 1);
      return;
    }

    const userData = {
      ...formData,
      age: Number(formData.age),
      weight: Number(formData.weight),
      height: formData.height ? Number(formData.height) : null,
      createdAt: new Date().toISOString(),
    };

    localStorage.setItem("fitnessUser", JSON.stringify(userData));

    setIsSubmitting(true);
    try {
      await api.put("/api/users/me", userData);
      toast.success("Profile setup complete!");
      setOnboardingCompleted(true);
      await fetchUser(user?.token || "");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save profile"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewMacros = computeMacroTargets({
    dailyCalorieIntake: formData.dailyCalorieIntake,
    goal: formData.goal as "lose" | "maintain" | "gain",
  });

  const stepLabels = ["Welcome", "Stats", "Goal & Targets", "Review"];

  return (
    <>
      <Toaster />
      <div className="onboarding-container px-4 sm:px-6 py-8">
        {/* Decorative Botanical Leaf Accents */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="pointer-events-none absolute -top-10 -left-10 size-52 text-[#DCE8DC] dark:text-[#1A2E23]/60 opacity-80"
        >
          <path
            fill="currentColor"
            d="M42 18C98 16 146 58 158 118C104 128 52 94 42 18ZM12 96C64 88 106 118 116 170C68 176 22 146 12 96Z"
          />
        </svg>

        {/* Top Bar with Brand & Theme Switch */}
        <div className="relative z-10 onboarding-wrapper flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="size-10 rounded-xl bg-[#590907] flex items-center justify-center shadow-sm">
              <DumbbellIcon className="size-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#29231F] dark:text-[#F8F1E5] leading-none">
                FitTrack
              </h1>
              <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
                Personalized Setup
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="size-10 rounded-full bg-[#FFF9F2] dark:bg-[#231B18] border border-[#EFE3D5] dark:border-[#3A2D28] flex items-center justify-center shadow-xs cursor-pointer"
          >
            {theme === "light" ? (
              <MoonIcon className="size-4.5 text-[#590907]" />
            ) : (
              <SunIcon className="size-4.5 text-[#FBBF24]" />
            )}
          </button>
        </div>

        {/* Numbered 1-2-3-4 Stepper */}
        <div className="relative z-10 onboarding-wrapper mb-6">
          <div className="flex items-center justify-between max-w-md mx-auto">
            {[1, 2, 3, 4].map((s, idx) => {
              const isCompleted = s < step;
              const isActive = s === step;
              return (
                <div key={s} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center gap-1">
                    <div
                      className={`size-8 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${
                        isCompleted
                          ? "bg-[#3D9A6B] border-[#3D9A6B] text-white"
                          : isActive
                            ? "bg-[#590907] border-[#590907] text-white ring-4 ring-[#F5D9CB]/60 dark:ring-[#590907]/30"
                            : "bg-[#FFF9F2] dark:bg-[#231B18] border-[#E5D6C3] dark:border-[#3A2D28] text-[#6E6259] dark:text-[#B9ADA2]"
                      }`}
                    >
                      {isCompleted ? <CheckIcon className="size-4" /> : s}
                    </div>
                    <span className="text-[10px] font-medium text-[#6E6259] dark:text-[#B9ADA2] hidden sm:block">
                      {stepLabels[idx]}
                    </span>
                  </div>

                  {idx < 3 && (
                    <div
                      className={`h-0.5 flex-1 mx-2 rounded-full transition-colors ${
                        s < step
                          ? "bg-[#3D9A6B]"
                          : "bg-[#E5D6C3] dark:bg-[#3A2D28]"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Card */}
        <div className="relative z-10 onboarding-wrapper flex-1">
          <Card className="p-6 sm:p-8 max-w-2xl mx-auto rounded-3xl">
            {step === 1 && (
              <div className="space-y-6">
                {/* Wellness Vector Illustration Banner */}
                <div className="rounded-2xl bg-gradient-to-br from-[#F8F1E5] to-[#DCE8DC]/55 dark:from-[#1B1412] dark:to-[#1A2E23]/60 border border-[#EFE3D5] dark:border-[#2B4B39] p-5 flex flex-col sm:flex-row items-center gap-5">
                  <svg
                    viewBox="0 0 120 120"
                    className="size-24 shrink-0"
                    aria-hidden="true"
                  >
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      className="fill-[#DCE8DC] dark:fill-[#233A2C]"
                    />
                    <circle cx="66" cy="30" r="9" className="fill-[#590907]" />
                    <path
                      d="M52 46 L68 44 L76 62 L62 68 L54 88 M68 44 L86 52 M48 56 L36 66 M64 66 L78 86"
                      stroke="#590907"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </svg>

                  <div className="text-center sm:text-left">
                    <h2 className="text-xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Welcome to FitTrack, {user?.username || "Athlete"}!
                    </h2>
                    <p className="text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-1">
                      Your personal fitness journey starts here. Let&apos;s tailor your daily nutrition and activity targets.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="size-10 rounded-xl bg-[#F5D9CB] dark:bg-[#2E1F19] flex items-center justify-center shrink-0">
                    <User className="size-5 text-[#590907] dark:text-[#F4B4A8]" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      How old are you?
                    </h3>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Helps calibrate baseline daily calorie &amp; burn needs
                    </p>
                  </div>
                </div>

                <Input
                  label="Age"
                  type="number"
                  value={formData.age}
                  onChange={(v) => updateField("age", v)}
                  placeholder="Enter your age (13-120)"
                  min={13}
                  max={120}
                  required
                />
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div className="flex items-center gap-3.5">
                  <div className="size-11 rounded-xl bg-[#DCE8DC] dark:bg-[#1A2E23] flex items-center justify-center shrink-0">
                    <ScaleIcon className="size-5 text-[#3D9A6B] dark:text-[#6EE7B7]" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Your Measurements
                    </h2>
                    <p className="text-[#6E6259] dark:text-[#B9ADA2] text-sm">
                      Helps calculate BMI and personalized coaching context
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <Input
                    label="Weight (kg)"
                    type="number"
                    step="0.1"
                    value={formData.weight}
                    onChange={(v) => updateField("weight", v)}
                    placeholder="Enter your weight in kg (20-300)"
                    min={20}
                    max={300}
                    required
                  />

                  <Input
                    label="Height (cm) — Optional"
                    type="number"
                    value={formData.height}
                    onChange={(v) => updateField("height", v)}
                    placeholder="Enter your height in cm (100-250)"
                    min={100}
                    max={250}
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <div className="flex items-center gap-3.5">
                  <div className="size-11 rounded-xl bg-[#F7E5CF] dark:bg-[#302216] flex items-center justify-center shrink-0">
                    <Target className="size-5 text-[#D97724] dark:text-[#FBBF24]" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Choose Your Fitness Goal
                    </h2>
                    <p className="text-[#6E6259] dark:text-[#B9ADA2] text-sm">
                      Auto-calibrates your daily calorie &amp; macro split
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {goalOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        const age = Number(formData.age);
                        const range =
                          ageRanges.find((r) => age <= r.max) ||
                          ageRanges[ageRanges.length - 1];

                        let intake = range.maintain;
                        let burn = range.burn;

                        if (option.value === "lose") {
                          intake -= 400;
                          burn += 100;
                        } else if (option.value === "gain") {
                          intake += 500;
                          burn -= 100;
                        }

                        setFormData({
                          ...formData,
                          goal: option.value as "lose" | "maintain" | "gain",
                          dailyCalorieIntake: intake,
                          dailyCalorieBurn: burn,
                        });
                      }}
                      className={`onboarding-option-btn font-semibold ${
                        formData.goal === option.value
                          ? "ring-2 ring-[#590907] dark:ring-[#C85A50] bg-[#F5D9CB]/45 dark:bg-[#590907]/25"
                          : ""
                      }`}
                    >
                      <span className="text-sm sm:text-base text-[#29231F] dark:text-[#F8F1E5]">
                        {option.label}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="border-t border-[#EFE3D5] dark:border-[#3A2D28] pt-5 space-y-5">
                  <Slider
                    label="Daily Calorie Intake"
                    min={1000}
                    max={4000}
                    step={50}
                    value={formData.dailyCalorieIntake}
                    onChange={(v) => updateField("dailyCalorieIntake", v)}
                    unit="kcal"
                    infoText="The daily calories you aim to consume."
                  />
                  <Slider
                    label="Daily Calorie Burn"
                    min={100}
                    max={2000}
                    step={50}
                    value={formData.dailyCalorieBurn}
                    onChange={(v) => updateField("dailyCalorieBurn", v)}
                    unit="kcal"
                    infoText="The daily calories you aim to burn through activity."
                  />

                  <div className="p-3.5 rounded-xl bg-[#DCE8DC]/55 dark:bg-[#1A2E23] border border-[#BFD6BF] dark:border-[#2B4B39] text-xs text-[#29231F] dark:text-[#F8F1E5] flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      Estimated Macro Split:
                    </span>
                    <span className="font-bold">
                      Protein {previewMacros.protein}g · Carbs{" "}
                      {previewMacros.carbs}g · Fat {previewMacros.fat}g
                    </span>
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <div className="flex items-center gap-3.5">
                  <div className="size-12 rounded-2xl bg-[#DCE8DC] dark:bg-[#1A2E23] flex items-center justify-center shrink-0">
                    <CheckCircle2Icon className="size-6 text-[#3D9A6B] dark:text-[#6EE7B7]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                      Review &amp; Start
                    </h2>
                    <p className="text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                      Confirm your profile metrics and enter your FitTrack dashboard
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div className="ft-kpi-peach p-3.5">
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Age &amp; Weight
                    </p>
                    <p className="font-bold mt-0.5 text-[#29231F] dark:text-[#F8F1E5]">
                      {formData.age} yrs · {formData.weight} kg
                    </p>
                  </div>

                  <div className="ft-kpi-sage p-3.5">
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Goal
                    </p>
                    <p className="font-bold mt-0.5 text-[#29231F] dark:text-[#F8F1E5]">
                      {goalLabels[formData.goal as keyof typeof goalLabels] ||
                        formData.goal}
                    </p>
                  </div>

                  <div className="col-span-2 sm:col-span-1 ft-kpi-rose p-3.5">
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Daily Intake
                    </p>
                    <p className="font-bold text-[#590907] dark:text-[#F4B4A8] mt-0.5">
                      {formData.dailyCalorieIntake} kcal
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F7E5CF]/65 dark:bg-[#302216] border border-[#EAD0B0] dark:border-[#4E3621] text-sm text-[#29231F] dark:text-[#F8F1E5] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Daily Burn Target:{" "}
                    <strong>{formData.dailyCalorieBurn} kcal</strong>
                  </span>
                  <span>
                    Macros: <strong>{previewMacros.protein}g P</strong> ·{" "}
                    <strong>{previewMacros.carbs}g C</strong> ·{" "}
                    <strong>{previewMacros.fat}g F</strong>
                  </span>
                </div>
              </div>
            )}

            {/* Navigation Footer */}
            <div className="mt-8 pt-5 border-t border-[#EFE3D5] dark:border-[#3A2D28] flex gap-3 justify-between">
              <div>
                {step > 1 && (
                  <Button
                    variant="secondary"
                    onClick={() => setStep(step - 1)}
                    disabled={isSubmitting}
                    className="rounded-full"
                  >
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                )}
              </div>

              <Button
                onClick={handleNext}
                disabled={isSubmitting}
                className="rounded-full px-7 ml-auto"
              >
                {step === totalSteps
                  ? isSubmitting
                    ? "Saving Setup..."
                    : "Complete Setup"
                  : "Next"}
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
};

export default Onboarding;

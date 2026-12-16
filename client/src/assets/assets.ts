import { CoffeeIcon, CookieIcon, MoonIcon, SunIcon } from "lucide-react";
import type { UserData, FoodEntry, ActivityEntry } from "../types";

export const dummyUser: UserData & { id: string; email: string; username: string } = {
    id: "user_123",
    username: "DemoUser",
    name: "Demo User",
    email: "demo@example.com",
    age: 30,
    weight: 75,
    height: 175,
    goal: "maintain",
    dailyCalorieIntake: 2200,
    dailyCalorieBurn: 400,
    createdAt: new Date().toISOString(),
};

export const dummyFoodLogs: FoodEntry[] = [
    {
        id: "food_1",
        documentId: "doc_food_1",
        name: "Oatmeal with Blueberries",
        calories: 300,
        mealType: "breakfast",
        date: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
    },
    {
        id: "food_2",
        documentId: "doc_food_2",
        name: "Grilled Chicken Salad",
        calories: 450,
        mealType: "lunch",
        date: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
    },
];

export const dummyActivityLogs: ActivityEntry[] = [
    {
        id: 1,
        documentId: "doc_act_1",
        name: "Morning Run",
        duration: 30,
        calories: 300,
        date: new Date().toISOString().split("T")[0],
        createdAt: new Date().toISOString(),
    },
];

export const quickActivities = [
    { name: "Walking", emoji: "🚶", rate: 5 },
    { name: "Running", emoji: "🏃", rate: 11 },
    { name: "Cycling", emoji: "🚴", rate: 8 },
    { name: "Swimming", emoji: "🏊", rate: 10 },
    { name: "Yoga", emoji: "🧘", rate: 4 },
    { name: "Weight Training", emoji: "🏋️", rate: 6 },
];

export const mealTypeOptions = [
    { value: "breakfast", label: "🌅 Breakfast" },
    { value: "lunch", label: "☀️ Lunch" },
    { value: "dinner", label: "🌙 Dinner" },
    { value: "snack", label: "🍪 Snack" },
];

export const quickActivitiesFoodLog = [
    { name: "breakfast", emoji: "🌮" },
    { name: "lunch", emoji: "🌅" },
    { name: "dinner", emoji: "🌙" },
    { name: "snack", emoji: "🍪" },
];

export const mealColors = {
    breakfast: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
    lunch: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
    dinner: "bg-rose-100 text-[#590907] dark:bg-[#590907]/30 dark:text-[#F4B4A8]",
    snack: "bg-[#E5EFE8] text-[#2E7D54] dark:bg-[#193024] dark:text-[#6EE7B7]",
};

export const mealIcons = {
    breakfast: CoffeeIcon,
    lunch: SunIcon,
    dinner: MoonIcon,
    snack: CookieIcon,
};

export const goalOptions = [
    { value: "lose", label: "Lose Weight" },
    { value: "maintain", label: "Maintain Weight" },
    { value: "gain", label: "Gain Muscle" },
];

export const goalLabels = {
    lose: "Lose Weight",
    maintain: "Maintain Weight",
    gain: "Gain Muscle",
};

export const ageRanges = [
    { max: 15, maintain: 2500, burn: 600 },
    { max: 18, maintain: 2550, burn: 600 },
    { max: 21, maintain: 2500, burn: 550 },
    { max: 24, maintain: 2450, burn: 550 },
    { max: 27, maintain: 2400, burn: 525 },
    { max: 30, maintain: 2350, burn: 500 },
    { max: 33, maintain: 2300, burn: 475 },
    { max: 36, maintain: 2250, burn: 475 },
    { max: 39, maintain: 2200, burn: 450 },
    { max: 42, maintain: 2150, burn: 450 },
    { max: 45, maintain: 2100, burn: 425 },
    { max: 48, maintain: 2050, burn: 425 },
    { max: 51, maintain: 2000, burn: 400 },
    { max: 54, maintain: 1950, burn: 400 },
    { max: 57, maintain: 1900, burn: 375 },
    { max: 60, maintain: 1850, burn: 375 },
    { max: 63, maintain: 1800, burn: 350 },
    { max: 66, maintain: 1750, burn: 350 },
    { max: 69, maintain: 1700, burn: 325 },
    { max: 72, maintain: 1650, burn: 325 },
    { max: 75, maintain: 1600, burn: 300 },
    { max: 120, maintain: 1500, burn: 300 },
];

export const getMotivationalMessage = (caloriesConsumed: number, activeMinutes: number, DAILY_CALORIE_LIMIT: number) => {
    const percentage = (caloriesConsumed / DAILY_CALORIE_LIMIT) * 100;

    if (caloriesConsumed === 0 && activeMinutes === 0) {
        return { text: "Ready to crush today? Start logging!", emoji: "💪" };
    }
    if (percentage > 100) {
        return { text: "Over limit, but tomorrow is a new day!", emoji: "🌅" };
    }
    if (percentage >= 80) {
        return { text: "Almost at your limit, stay mindful!", emoji: "⚡" };
    }
    if (activeMinutes >= 30) {
        return { text: "Great workout today! Keep it up!", emoji: "🔥" };
    }
    if (percentage >= 50) {
        return { text: "You're doing great, keep going!", emoji: "✨" };
    }
    return { text: "Every step counts. You've got this!", emoji: "🚀" };
};

export interface MacroSummary {
    protein: number;
    carbs: number;
    fat: number;
    hasAnyMacros: boolean;
}

const MACRO_RATIOS: Record<string, { protein: number; carbs: number; fat: number }> = {
    lose: { protein: 0.30, carbs: 0.40, fat: 0.30 },
    maintain: { protein: 0.25, carbs: 0.45, fat: 0.30 },
    gain: { protein: 0.25, carbs: 0.50, fat: 0.25 },
};

export const roundMacro = (value: number): number => Math.round(value * 10) / 10;

export const computeMacroTargets = (user: {
    dailyCalorieIntake?: number;
    goal?: "lose" | "maintain" | "gain" | null;
    dailyProteinTarget?: number;
    dailyCarbsTarget?: number;
    dailyFatTarget?: number;
} | null) => {
    const calories = user?.dailyCalorieIntake && user.dailyCalorieIntake > 0 ? user.dailyCalorieIntake : 2000;
    const ratios = MACRO_RATIOS[user?.goal || "maintain"] || MACRO_RATIOS.maintain;

    return {
        protein: user?.dailyProteinTarget ?? Math.max(1, Math.round((calories * ratios.protein) / 4)),
        carbs: user?.dailyCarbsTarget ?? Math.max(1, Math.round((calories * ratios.carbs) / 4)),
        fat: user?.dailyFatTarget ?? Math.max(1, Math.round((calories * ratios.fat) / 9)),
    };
};

export const sumMacros = (entries: FoodEntry[]): MacroSummary => {
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let hasAnyMacros = false;

    for (const entry of entries) {
        if (typeof entry.protein === "number" && Number.isFinite(entry.protein)) {
            protein += entry.protein;
            hasAnyMacros = true;
        }
        if (typeof entry.carbs === "number" && Number.isFinite(entry.carbs)) {
            carbs += entry.carbs;
            hasAnyMacros = true;
        }
        if (typeof entry.fat === "number" && Number.isFinite(entry.fat)) {
            fat += entry.fat;
            hasAnyMacros = true;
        }
    }

    return {
        protein: roundMacro(protein),
        carbs: roundMacro(carbs),
        fat: roundMacro(fat),
        hasAnyMacros,
    };
};

export const formatEntryMacros = (entry: FoodEntry): string | null => {
    const parts: string[] = [];
    if (typeof entry.protein === "number" && Number.isFinite(entry.protein)) {
        parts.push(`P: ${roundMacro(entry.protein)}g`);
    }
    if (typeof entry.carbs === "number" && Number.isFinite(entry.carbs)) {
        parts.push(`C: ${roundMacro(entry.carbs)}g`);
    }
    if (typeof entry.fat === "number" && Number.isFinite(entry.fat)) {
        parts.push(`F: ${roundMacro(entry.fat)}g`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
};

export type DatePeriod = "today" | "week" | "month";

export const isDateWithinPeriod = (
    isoDate: string | undefined,
    activePeriod: DatePeriod,
    today: string,
): boolean => {
    const entryDay = isoDate?.split("T")[0];
    if (!entryDay) return false;
    if (activePeriod === "today") return entryDay === today;

    const daysBack = activePeriod === "week" ? 6 : 29;
    const cutoffDate = new Date();
    cutoffDate.setUTCDate(cutoffDate.getUTCDate() - daysBack);
    const cutoffStr = cutoffDate.toISOString().split("T")[0];
    return entryDay >= cutoffStr && entryDay <= today;
};

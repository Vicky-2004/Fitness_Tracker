// User
export type User = {
    id: number | string;
    email: string;
    username: string;
    token: string;
    documentId?: string;
    age?: number | null;
    weight?: number | null;
    height?: number | null;
    goal?: "lose" | "maintain" | "gain" | null;
    dailyCalorieIntake?: number;
    dailyCalorieBurn?: number;
    dailyProteinTarget?: number;
    dailyCarbsTarget?: number;
    dailyFatTarget?: number;
    createdAt?: string;
} | null;

// Credentials
export type Credentials = {
    username?: string;
    email: string;
    password: string;
};

// User Form Data
export interface UserData {
    name: string;
    age: number;
    weight: number;
    height: number | null;
    goal: "lose" | "maintain" | "gain";
    dailyCalorieIntake?: number;
    dailyCalorieBurn?: number;
    createdAt: string;
}

// Profile Form Data
export interface ProfileFormData {
    age: number;
    weight: number;
    height: number;
    goal: string;
    dailyCalorieIntake: number;
    dailyCalorieBurn: number;
}

// Food
export interface FormData {
    name: string;
    calories: number;
    mealType: string;
    protein?: number | null;
    carbs?: number | null;
    fat?: number | null;
}

// Food Entry
export interface FoodEntry {
    id: number | string;
    name: string;
    calories: number;
    protein?: number | null;
    carbs?: number | null;
    fat?: number | null;
    mealType: "breakfast" | "lunch" | "dinner" | "snack";
    date: string;
    createdAt?: string;
    documentId?: string;
}

// Activity Entry
export interface ActivityEntry {
    id: number;
    name: string;
    duration: number;
    calories: number;
    date: string;
    documentId: string;
    createdAt?: string;
}

// Coach Types
export type CoachIntent = "nutrition" | "exercise" | "progress" | "general";

export interface CoachMessage {
    id: number;
    documentId: string;
    threadId: string;
    role: "user" | "assistant";
    intent?: CoachIntent | string | null;
    content: string;
    createdAt: string;
}

export interface CoachThreadSummary {
    id: number;
    documentId: string;
    title: string;
    messageCount: number;
    lastMessagePreview?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CoachContextSnapshot {
    goal?: string | null;
    dailyCalorieIntake: number;
    dailyCalorieBurn: number;
    dailyProteinTarget: number;
    dailyCarbsTarget: number;
    dailyFatTarget: number;
    todayCaloriesIn: number;
    todayCaloriesOut: number;
    todayProtein: number;
    todayCarbs: number;
    todayFat: number;
    todayActiveMinutes: number;
    foodLogsCount: number;
    activityLogsCount: number;
    hasCompleteProfile: boolean;
}

export interface CoachThreadDetailResponse {
    thread: CoachThreadSummary;
    messages: CoachMessage[];
}

export interface CoachChatResponse {
    thread: CoachThreadSummary;
    userMessage: CoachMessage;
    assistantMessage: CoachMessage;
    intent: CoachIntent;
    contextSummary: CoachContextSnapshot;
}

// Weekly Analyst Types
export interface WeeklyDayBreakdown {
    date: string;
    dayLabel: string;
    caloriesConsumed: number;
    caloriesBurned: number;
    netCalories: number;
    protein: number;
    carbs: number;
    fat: number;
    activeMinutes: number;
    foodEntriesCount: number;
    activityEntriesCount: number;
    macroEntriesCount: number;
}

export interface WeeklyMetricsSummary {
    startDate: string;
    endDate: string;
    daysAnalyzed: number;
    goal?: string | null;
    dailyCalorieIntakeTarget: number;
    dailyCalorieBurnTarget: number;
    dailyProteinTarget: number;
    dailyCarbsTarget: number;
    dailyFatTarget: number;
    totalCaloriesConsumed: number;
    totalCaloriesBurned: number;
    totalActivityMinutes: number;
    totalFoodEntries: number;
    totalActivityEntries: number;
    avgCaloriesConsumed: number;
    avgCaloriesBurned: number;
    avgActiveDayCaloriesBurned: number;
    avgProtein: number;
    avgCarbs: number;
    avgFat: number;
    calorieTargetPct: number;
    burnTargetPct: number;
    proteinTargetPct: number;
    carbsTargetPct: number;
    fatTargetPct: number;
    daysTrackedFood: number;
    daysTrackedActivity: number;
    daysWithAnyLog: number;
    daysWithMacroData: number;
    legacyEntriesWithoutMacros: number;
    consistencyScore: number;
    missingLogDays: string[];
    missingFoodDays: string[];
    missingActivityDays: string[];
    hasCompleteProfile: boolean;
    dailyBreakdown: WeeklyDayBreakdown[];
}

export interface WeeklyInsightsData {
    summary: string;
    nutritionInsights: string[];
    activityInsights: string[];
    progressObservations: string[];
    recommendations: string[];
    aiGenerated: boolean;
}

export interface WeeklyAnalysisResponse {
    metrics: WeeklyMetricsSummary;
    insights: WeeklyInsightsData | null;
}

export type AppContextType = {
    user: User;
    setUser: React.Dispatch<React.SetStateAction<User>>;
    login: (credentials: Credentials) => Promise<void>;
    signup: (credentials: Credentials) => Promise<void>;
    fetchUser: (token: string) => Promise<void>;
    isUserFetched: boolean;
    logout: () => void;
    onboardingCompleted: boolean;
    setOnboardingCompleted: React.Dispatch<React.SetStateAction<boolean>>;
    allFoodLogs: FoodEntry[];
    setAllFoodLogs: React.Dispatch<React.SetStateAction<FoodEntry[]>>;
    allActivityLogs: ActivityEntry[];
    setAllActivityLogs: React.Dispatch<React.SetStateAction<ActivityEntry[]>>;
};

export const initialState: AppContextType = {
    user: null,
    setUser: () => {},
    login: async () => {},
    signup: async () => {},
    fetchUser: async () => {},
    isUserFetched: false,
    logout: () => {},
    onboardingCompleted: false,
    setOnboardingCompleted: () => {},
    allFoodLogs: [],
    setAllFoodLogs: () => {},
    allActivityLogs: [],
    setAllActivityLogs: () => {},
};

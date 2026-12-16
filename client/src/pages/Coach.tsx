import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircleIcon,
  BotIcon,
  Loader2Icon,
  MessageSquareIcon,
  PlusIcon,
  RefreshCwIcon,
  SendIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import toast from "react-hot-toast";

import { useAppContext } from "../context/AppContext";
import { computeMacroTargets, goalLabels, sumMacros } from "../assets/assets";
import api, { getApiErrorMessage } from "../configs/api";
import TopBar from "../components/TopBar";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import type {
  CoachChatResponse,
  CoachMessage,
  CoachThreadDetailResponse,
  CoachThreadSummary,
} from "../types";

const MAX_MESSAGE_LENGTH = 2000;

const TOPIC_CHIPS = [
  {
    label: "Nutrition Tips",
    prompt: "Give me practical nutrition tips based on my logged meals today.",
  },
  {
    label: "Workout Plan",
    prompt: "Recommend a 30-minute workout aligned with my fitness goal.",
  },
  {
    label: "Diet Advice",
    prompt: "Suggest a balanced meal idea for my remaining calories today.",
  },
  {
    label: "Health Tips",
    prompt: "How am I tracking toward my calorie and protein goals today?",
  },
];

const COMPOSER_SHORTCUTS = [
  "Create meal plan",
  "Best exercises",
  "Nutrition tips",
];

const INTENT_BADGE_LABELS: Record<string, string> = {
  nutrition: "Nutrition",
  exercise: "Exercise",
  progress: "Progress",
  general: "Coaching",
};

const Coach = () => {
  const { user, allFoodLogs, allActivityLogs } = useAppContext();

  const [threads, setThreads] = useState<CoachThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [topSearchDraft, setTopSearchDraft] = useState("");
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [failedPrompt, setFailedPrompt] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeThreadRef = useRef<string | null>(null);
  activeThreadRef.current = activeThreadId;

  const userInitial = (user?.username || "U").slice(0, 1).toUpperCase();

  const todayStats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const todaysFood = allFoodLogs.filter(
      (item) => item.createdAt?.split("T")[0] === today,
    );
    const todaysActivity = allActivityLogs.filter(
      (item) => item.createdAt?.split("T")[0] === today,
    );

    const caloriesIn = todaysFood.reduce((sum, item) => sum + item.calories, 0);
    const caloriesOut = todaysActivity.reduce(
      (sum, item) => sum + (item.calories || 0),
      0,
    );
    const activeMinutes = todaysActivity.reduce(
      (sum, item) => sum + item.duration,
      0,
    );
    const calorieTarget = user?.dailyCalorieIntake || 2000;
    const burnTarget = user?.dailyCalorieBurn || 400;
    const macroTargets = computeMacroTargets(user);
    const macros = sumMacros(todaysFood);
    const goalKey = user?.goal as keyof typeof goalLabels | undefined;

    return {
      caloriesIn,
      caloriesOut,
      activeMinutes,
      calorieTarget,
      burnTarget,
      macroTargets,
      macros,
      goalText: goalKey ? goalLabels[goalKey] : "Not set",
      hasLogs: allFoodLogs.length > 0 || allActivityLogs.length > 0,
    };
  }, [user, allFoodLogs, allActivityLogs]);

  const loadThreadMessages = useCallback(async (threadDocumentId: string) => {
    setIsLoadingMessages(true);
    setErrorBanner(null);
    setFailedPrompt(null);
    try {
      const { data } = await api.get<CoachThreadDetailResponse>(
        `/api/coach/threads/${threadDocumentId}`,
      );
      if (activeThreadRef.current === threadDocumentId) {
        setMessages(data.messages);
      }
    } catch (error: unknown) {
      const message = getApiErrorMessage(
        error,
        "Unable to load conversation messages.",
      );
      setErrorBanner(message);
      toast.error(message);
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  const loadThreads = useCallback(async () => {
    setIsLoadingThreads(true);
    setErrorBanner(null);
    try {
      const { data } = await api.get<CoachThreadSummary[]>(
        "/api/coach/threads",
      );
      setThreads(data);
      if (data.length > 0) {
        const firstId = data[0].documentId;
        setActiveThreadId(firstId);
        activeThreadRef.current = firstId;
        await loadThreadMessages(firstId);
      } else {
        setActiveThreadId(null);
        setMessages([]);
      }
    } catch (error: unknown) {
      const message = getApiErrorMessage(
        error,
        "Unable to load your coach history.",
      );
      setErrorBanner(message);
      toast.error(message);
    } finally {
      setIsLoadingThreads(false);
    }
  }, [loadThreadMessages]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const handleSelectThread = async (threadDocumentId: string) => {
    if (isSending || threadDocumentId === activeThreadId) return;
    setActiveThreadId(threadDocumentId);
    activeThreadRef.current = threadDocumentId;
    await loadThreadMessages(threadDocumentId);
  };

  const handleNewChat = () => {
    if (isSending) return;
    setActiveThreadId(null);
    activeThreadRef.current = null;
    setMessages([]);
    setErrorBanner(null);
    setFailedPrompt(null);
  };

  const handleDeleteThread = async (threadDocumentId: string) => {
    if (isSending) return;
    const confirmed = window.confirm(
      "Delete this coaching conversation? This cannot be undone.",
    );
    if (!confirmed) return;

    try {
      await api.delete(`/api/coach/threads/${threadDocumentId}`);
      const remaining = threads.filter(
        (item) => item.documentId !== threadDocumentId,
      );
      setThreads(remaining);

      if (activeThreadId === threadDocumentId) {
        if (remaining.length > 0) {
          const nextId = remaining[0].documentId;
          setActiveThreadId(nextId);
          activeThreadRef.current = nextId;
          await loadThreadMessages(nextId);
        } else {
          setActiveThreadId(null);
          activeThreadRef.current = null;
          setMessages([]);
        }
      }
      toast.success("Conversation deleted");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to delete conversation"));
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      toast.error("Please enter a question for your coach.");
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      toast.error(
        `Please keep messages under ${MAX_MESSAGE_LENGTH} characters.`,
      );
      return;
    }
    if (isSending) return;

    const targetThreadId = activeThreadId;
    const optimisticId = -Date.now();
    const optimisticMessage: CoachMessage = {
      id: optimisticId,
      documentId: `temp-${optimisticId}`,
      threadId: targetThreadId || "pending",
      role: "user",
      intent: null,
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    setIsSending(true);
    setErrorBanner(null);
    setFailedPrompt(null);
    setDraft("");
    setMessages((prev) => [...prev, optimisticMessage]);

    try {
      const { data } = await api.post<CoachChatResponse>("/api/coach/chat", {
        message: trimmed,
        threadId: targetThreadId,
      });

      setMessages((prev) => [
        ...prev.filter((item) => item.id !== optimisticId),
        data.userMessage,
        data.assistantMessage,
      ]);

      setActiveThreadId(data.thread.documentId);
      activeThreadRef.current = data.thread.documentId;
      setThreads((prev) => [
        data.thread,
        ...prev.filter((item) => item.documentId !== data.thread.documentId),
      ]);
    } catch (error: unknown) {
      setMessages((prev) => prev.filter((item) => item.id !== optimisticId));
      const message = getApiErrorMessage(
        error,
        "Coach is temporarily unavailable. Please try again.",
      );
      setErrorBanner(message);
      setFailedPrompt(trimmed);
      setDraft(trimmed);
      toast.error(message);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessage(draft);
  };

  const handleKeyDown = async (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      await sendMessage(draft);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  return (
    <div className="page-container">
      <TopBar
        searchPlaceholder="Ask your fitness coach..."
        searchValue={topSearchDraft}
        onSearchChange={setTopSearchDraft}
        onSearchSubmit={async (value) => {
          setTopSearchDraft("");
          await sendMessage(value);
        }}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Coach Identity Header Card */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative size-14 rounded-2xl bg-[#DCE8DC] dark:bg-[#1A2E23] border border-[#BFD6BF] dark:border-[#2B4B39] flex items-center justify-center shrink-0">
                <BotIcon className="size-7 text-[#590907] dark:text-[#F4B4A8]" />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-[#FFF9F2] dark:border-[#231B18] ${
                    errorBanner ? "bg-[#D97724]" : "bg-[#3D9A6B]"
                  }`}
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#29231F] dark:text-[#F8F1E5]">
                    FitTrack Coach
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      errorBanner
                        ? "bg-[#F7E5CF] text-[#B45309] dark:bg-[#302216] dark:text-[#FBBF24]"
                        : "bg-[#DCE8DC] text-[#246644] dark:bg-[#1A2E23] dark:text-[#6EE7B7]"
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        errorBanner ? "bg-[#D97724]" : "bg-[#3D9A6B]"
                      }`}
                    />
                    {errorBanner ? "Reconnect Ready" : "Online"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2] mt-0.5">
                  Your personal AI fitness coach — personalized by your logs &amp; goals
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              onClick={handleNewChat}
              disabled={isSending}
              className="rounded-full"
            >
              <PlusIcon className="size-4" />
              New Chat
            </Button>
          </div>

          {/* Context Pills */}
          <div className="mt-4 pt-3.5 border-t border-[#EFE3D5] dark:border-[#3A2D28] flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-[#590907]/10 dark:bg-[#590907]/35 text-[#590907] dark:text-[#F4B4A8] font-semibold">
              Goal: {todayStats.goalText}
            </span>
            <span className="px-3 py-1 rounded-full bg-[#F5D9CB]/60 dark:bg-[#2E1F19] text-[#29231F] dark:text-[#F8F1E5] font-medium">
              Intake: {todayStats.caloriesIn} / {todayStats.calorieTarget} kcal
            </span>
            <span className="px-3 py-1 rounded-full bg-[#F7E5CF]/70 dark:bg-[#302216] text-[#29231F] dark:text-[#F8F1E5] font-medium">
              Burn: {todayStats.caloriesOut} / {todayStats.burnTarget} kcal (
              {todayStats.activeMinutes} min)
            </span>
            <span className="px-3 py-1 rounded-full bg-[#DCE8DC]/75 dark:bg-[#1A2E23] text-[#29231F] dark:text-[#F8F1E5] font-medium">
              Macros: P {todayStats.macros.protein}/
              {todayStats.macroTargets.protein}g · C {todayStats.macros.carbs}/
              {todayStats.macroTargets.carbs}g · F {todayStats.macros.fat}/
              {todayStats.macroTargets.fat}g
            </span>
            {!todayStats.hasLogs && (
              <span className="text-[#6E6259] dark:text-[#B9ADA2] ml-auto">
                Log food or workouts for deeper tailored insights
              </span>
            )}
          </div>
        </Card>

        {/* Topic Prompt Quick Strip */}
        <div className="flex flex-wrap items-center gap-2">
          {TOPIC_CHIPS.map((topic) => (
            <button
              key={topic.label}
              type="button"
              disabled={isSending}
              onClick={() => sendMessage(topic.prompt)}
              className="px-3.5 py-2 rounded-full bg-[#FFF9F2] dark:bg-[#231B18] border border-[#E5D6C3] dark:border-[#3A2D28] hover:border-[#590907] dark:hover:border-[#C85A50] text-xs font-semibold text-[#29231F] dark:text-[#F8F1E5] shadow-2xs transition-colors cursor-pointer"
            >
              {topic.label}
            </button>
          ))}
        </div>

        {/* Conversation Threads Selector */}
        {threads.length > 0 && (
          <Card className="p-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-xs font-semibold text-[#6E6259] dark:text-[#B9ADA2] shrink-0 px-1">
                Sessions:
              </span>
              {threads.map((thread) => {
                const isSelected = thread.documentId === activeThreadId;
                return (
                  <div
                    key={thread.documentId}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shrink-0 transition-colors ${
                      isSelected
                        ? "bg-[#590907] border-[#590907] text-white"
                        : "bg-[#F8F1E5] dark:bg-[#1B1412] border-[#E5D6C3] dark:border-[#3A2D28] text-[#29231F] dark:text-[#D5C9BE] hover:border-[#590907]/50 dark:hover:border-[#C85A50]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectThread(thread.documentId)}
                      disabled={isSending}
                      className="flex items-center gap-1.5 cursor-pointer max-w-[175px] truncate"
                      title={thread.title}
                    >
                      <MessageSquareIcon className="size-3.5 shrink-0" />
                      <span className="truncate">{thread.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteThread(thread.documentId)}
                      disabled={isSending}
                      aria-label={`Delete conversation ${thread.title}`}
                      className={`p-0.5 cursor-pointer ${
                        isSelected
                          ? "text-[#E6CBC8] hover:text-white"
                          : "text-[#8C7B6E] dark:text-[#9E9286] hover:text-red-600 dark:hover:text-red-400"
                      }`}
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* Chat Area */}
        <Card className="flex flex-col min-h-[450px] max-h-[65vh]">
          <div className="flex-1 overflow-y-auto pr-1 space-y-4">
            {isLoadingThreads || isLoadingMessages ? (
              <div className="h-72 flex flex-col items-center justify-center gap-3 text-[#6E6259] dark:text-[#B9ADA2]">
                <Loader2Icon className="size-7 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
                <p className="text-sm">Loading coaching conversation...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-5 px-2 flex flex-col items-center text-center">
                <div className="max-w-lg w-full text-left rounded-2xl bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] p-4 mb-5 flex items-start gap-3">
                  <div className="size-9 rounded-xl bg-[#590907] flex items-center justify-center shrink-0 mt-0.5">
                    <SparklesIcon className="size-4.5 text-white" />
                  </div>
                  <div className="text-sm text-[#29231F] dark:text-[#F8F1E5] space-y-1">
                    <p className="font-semibold">
                      Hi {user?.username || "there"}! 👋 What can we work on today?
                    </p>
                    <p className="text-xs text-[#6E6259] dark:text-[#B9ADA2]">
                      Ask about meal ideas, workout plans, macros, or progress tips for your {todayStats.goalText} goal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-2xl">
                  {TOPIC_CHIPS.map((topic) => (
                    <button
                      key={topic.prompt}
                      type="button"
                      disabled={isSending}
                      onClick={() => sendMessage(topic.prompt)}
                      className="text-left p-3.5 rounded-xl border border-[#E5D6C3] dark:border-[#3A2D28] bg-[#F8F1E5]/70 dark:bg-[#1B1412] hover:border-[#590907] dark:hover:border-[#C85A50] text-sm text-[#29231F] dark:text-[#F8F1E5] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-bold text-[#590907] dark:text-[#F4B4A8] mb-1">
                        {topic.label}
                      </p>
                      <p className="text-xs sm:text-sm text-[#6E6259] dark:text-[#D5C9BE]">
                        {topic.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  const intentLabel = msg.intent
                    ? INTENT_BADGE_LABELS[msg.intent] || null
                    : null;

                  return (
                    <div
                      key={msg.documentId}
                      className={`flex gap-3 ${
                        isUser ? "justify-end" : "justify-start"
                      }`}
                    >
                      {!isUser && (
                        <div className="size-8 rounded-full bg-[#DCE8DC] dark:bg-[#1A2E23] border border-[#BFD6BF] dark:border-[#2B4B39] flex items-center justify-center shrink-0 mt-1">
                          <BotIcon className="size-4 text-[#590907] dark:text-[#6EE7B7]" />
                        </div>
                      )}

                      <div
                        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          isUser
                            ? "bg-[#590907] text-[#FFF9F2] rounded-br-sm shadow-sm"
                            : "bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] text-[#29231F] dark:text-[#F8F1E5] rounded-bl-sm"
                        }`}
                      >
                        <div className="whitespace-pre-wrap break-words">
                          {msg.content}
                        </div>
                        <div
                          className={`mt-1.5 flex items-center gap-2 text-[11px] ${
                            isUser
                              ? "text-[#E6CBC8] justify-end"
                              : "text-[#7D7166] dark:text-[#9E9286]"
                          }`}
                        >
                          {!isUser && intentLabel && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FFF9F2] dark:bg-[#231B18] border border-[#E5D6C3] dark:border-[#3A2D28] text-[#590907] dark:text-[#F4B4A8] font-medium">
                              {intentLabel}
                            </span>
                          )}
                          <span>{formatTimestamp(msg.createdAt)}</span>
                        </div>
                      </div>

                      {isUser && (
                        <div className="size-8 rounded-full bg-[#3D0808] text-[#FFF9F2] text-xs font-bold flex items-center justify-center shrink-0 mt-1">
                          {userInitial}
                        </div>
                      )}
                    </div>
                  );
                })}

                {isSending && (
                  <div className="flex gap-3 justify-start">
                    <div className="size-8 rounded-full bg-[#DCE8DC] dark:bg-[#1A2E23] flex items-center justify-center shrink-0 mt-1">
                      <BotIcon className="size-4 text-[#590907] dark:text-[#6EE7B7]" />
                    </div>
                    <div className="rounded-2xl rounded-bl-sm px-4 py-3 bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#EFE3D5] dark:border-[#3A2D28] text-[#6E6259] dark:text-[#D5C9BE] text-sm flex items-center gap-2">
                      <Loader2Icon className="size-4 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
                      <span>
                        Reviewing your profile, macros &amp; logs...
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Inline Error Banner */}
          {errorBanner && (
            <div className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 flex flex-wrap items-center justify-between gap-2 text-sm text-red-700 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircleIcon className="size-4 shrink-0" />
                <span>{errorBanner}</span>
              </div>
              <div className="flex items-center gap-2">
                {failedPrompt ? (
                  <button
                    type="button"
                    onClick={() => sendMessage(failedPrompt)}
                    disabled={isSending}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 dark:bg-red-900/40 hover:bg-red-200 dark:hover:bg-red-900/60 text-xs font-medium cursor-pointer"
                  >
                    <RefreshCwIcon className="size-3.5" />
                    Retry
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={loadThreads}
                    disabled={isLoadingThreads}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 dark:bg-red-900/40 hover:bg-red-200 dark:hover:bg-red-900/60 text-xs font-medium cursor-pointer"
                  >
                    <RefreshCwIcon className="size-3.5" />
                    Reload
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quick Composer Shortcuts + Input */}
          <form
            onSubmit={handleSubmit}
            className="mt-4 pt-3.5 border-t border-[#EFE3D5] dark:border-[#3A2D28] space-y-2.5"
          >
            <div className="flex flex-wrap gap-1.5">
              {COMPOSER_SHORTCUTS.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setDraft((prev) => (prev ? `${prev} ${label}` : label))}
                  className="px-2.5 py-1 rounded-full bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#E5D6C3] dark:border-[#3A2D28] hover:border-[#590907] dark:hover:border-[#C85A50] text-[11px] font-medium text-[#6E6259] dark:text-[#D5C9BE] cursor-pointer transition-colors"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-end gap-2.5">
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={isSending || isLoadingThreads}
                placeholder="Type your message..."
                className="flex-1 px-4 py-2.5 rounded-2xl border border-[#E5D6C3] dark:border-[#44352F] bg-[#F8F1E5]/70 dark:bg-[#1B1412] text-[#29231F] dark:text-[#F8F1E5] placeholder-[#8C7B6E] dark:placeholder-[#8F8175] focus:outline-none focus:ring-2 focus:ring-[#590907] dark:focus:ring-[#C85A50] focus:border-transparent resize-none text-sm transition-all duration-200"
              />

              <Button
                type="submit"
                disabled={isSending || isLoadingThreads || !draft.trim()}
                className="shrink-0 h-11 px-4"
              >
                {isSending ? (
                  <Loader2Icon className="size-4 animate-spin" />
                ) : (
                  <SendIcon className="size-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </Button>
            </div>
            <div className="flex justify-between px-1 text-[11px] text-[#7D7166] dark:text-[#9E9286]">
              <span>Enter to send · Shift+Enter for new line</span>
              <span>
                {draft.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
};

export default Coach;

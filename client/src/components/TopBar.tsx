import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ActivityIcon,
  BarChart3Icon,
  BotIcon,
  DumbbellIcon,
  HomeIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
  UserIcon,
  UtensilsIcon,
  XIcon,
} from "lucide-react";

import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";

interface TopBarProps {
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: (value: string) => void;
}

const QUICK_ROUTES = [
  { label: "Dashboard", path: "/", icon: HomeIcon, keywords: "home summary overview calories" },
  { label: "Food Log", path: "/food", icon: UtensilsIcon, keywords: "meal breakfast lunch dinner snack snap macros" },
  { label: "Activity Log", path: "/activity", icon: ActivityIcon, keywords: "workout walk run cycle swim yoga burn" },
  { label: "AI Fitness Coach", path: "/coach", icon: BotIcon, keywords: "chat assistant advice nutrition workout plan" },
  { label: "Weekly Analyst", path: "/analyst", icon: BarChart3Icon, keywords: "insights report chart weekly consistency" },
  { label: "Profile & Settings", path: "/profile", icon: UserIcon, keywords: "account targets weight height goal logout" },
];

const TopBar = ({
  searchPlaceholder = "Search anything...",
  searchValue,
  onSearchChange,
  onSearchSubmit,
}: TopBarProps) => {
  const { user } = useAppContext();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [localQuery, setLocalQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);

  const isControlled = typeof onSearchChange === "function";
  const currentQuery = isControlled ? (searchValue ?? "") : localQuery;

  const userInitial = (user?.username || "U").slice(0, 1).toUpperCase();

  const quickMatches = useMemo(() => {
    const q = currentQuery.trim().toLowerCase();
    if (!q || isControlled) return [];
    return QUICK_ROUTES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q),
    );
  }, [currentQuery, isControlled]);

  const handleInputChange = (nextVal: string) => {
    if (isControlled) {
      onSearchChange(nextVal);
    } else {
      setLocalQuery(nextVal);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = currentQuery.trim();
    if (!trimmed) return;
    if (onSearchSubmit) {
      onSearchSubmit(trimmed);
      return;
    }
    if (!isControlled && quickMatches.length > 0) {
      navigate(quickMatches[0].path);
      setLocalQuery("");
      setIsFocused(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-[#F8F1E5]/90 dark:bg-[#161110]/90 backdrop-blur-md border-b border-[#EFE3D5]/90 dark:border-[#2C221E] transition-colors duration-200">
      {/* Mobile Compact Burgundy Brand Strip (< lg) */}
      <div className="lg:hidden bg-gradient-to-r from-[#590907] to-[#3D0808] text-white px-4 py-2.5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="size-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <DumbbellIcon className="size-4.5 text-[#FFF9F2]" />
          </div>
          <span className="text-base font-bold tracking-tight text-white">
            FitTrack
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/20 text-xs font-medium text-[#FFF9F2] transition-colors cursor-pointer"
          >
            {theme === "light" ? (
              <MoonIcon className="size-3.5" />
            ) : (
              <SunIcon className="size-3.5 text-[#FBBF24]" />
            )}
            <span>{theme === "light" ? "Dark" : "Light"}</span>
          </button>

          <Link
            to="/profile"
            aria-label="Open Profile"
            className="size-8 rounded-full bg-[#FFF9F2] text-[#590907] text-xs font-bold flex items-center justify-center shadow-sm"
          >
            {userInitial}
          </Link>
        </div>
      </div>

      {/* Main Search + Utility Row */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <form onSubmit={handleSubmit} className="relative">
            <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-[#8C7B6E] dark:text-[#9E9286] pointer-events-none" />
            <input
              type="text"
              value={currentQuery}
              onChange={(e) => handleInputChange(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setTimeout(() => setIsFocused(false), 160)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full pl-9 pr-8 py-2 rounded-full border border-[#E5D6C3] dark:border-[#3A2D28] bg-[#FFF9F2] dark:bg-[#231B18] text-xs sm:text-sm text-[#29231F] dark:text-[#F8F1E5] placeholder-[#8C7B6E] dark:placeholder-[#8F8175] shadow-[0_2px_10px_rgba(41,35,31,0.03)] focus:outline-none focus:ring-2 focus:ring-[#590907] dark:focus:ring-[#C85A50] transition-all"
            />
            {currentQuery && (
              <button
                type="button"
                onClick={() => handleInputChange("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#8C7B6E] hover:text-[#590907] dark:hover:text-[#F4B4A8] cursor-pointer"
              >
                <XIcon className="size-3.5" />
              </button>
            )}
          </form>

          {/* Route Quick-Jump Dropdown (when page doesn't override search) */}
          {!isControlled && isFocused && quickMatches.length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-2xl bg-[#FFF9F2] dark:bg-[#231B18] border border-[#EFE3D5] dark:border-[#3A2D28] shadow-xl py-1.5 z-40">
              {quickMatches.map((route) => {
                const Icon = route.icon;
                return (
                  <button
                    key={route.path}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      navigate(route.path);
                      setLocalQuery("");
                      setIsFocused(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-xs sm:text-sm text-[#29231F] dark:text-[#F8F1E5] hover:bg-[#F5D9CB]/45 dark:hover:bg-[#590907]/30 transition-colors cursor-pointer"
                  >
                    <Icon className="size-4 text-[#590907] dark:text-[#F4B4A8]" />
                    <span className="font-medium">{route.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop Theme Pill & Profile Initial Avatar */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light or dark mode"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-[#FFF9F2] dark:bg-[#231B18] border border-[#E5D6C3] dark:border-[#3A2D28] shadow-xs cursor-pointer transition-colors"
          >
            <span
              className={`size-7 rounded-full flex items-center justify-center transition-colors ${
                theme === "light"
                  ? "bg-[#F5D9CB] text-[#590907]"
                  : "text-[#8C7B6E] dark:text-[#9E9286]"
              }`}
            >
              <SunIcon className="size-3.5" />
            </span>
            <span
              className={`size-7 rounded-full flex items-center justify-center transition-colors ${
                theme === "dark"
                  ? "bg-[#590907] text-[#FFF9F2]"
                  : "text-[#8C7B6E]"
              }`}
            >
              <MoonIcon className="size-3.5" />
            </span>
          </button>

          <Link
            to="/profile"
            title={user?.username ? `${user.username} — Profile` : "Profile"}
            className="size-9 rounded-full bg-[#590907] hover:bg-[#3D0808] text-[#FFF9F2] text-sm font-bold flex items-center justify-center shadow-sm ring-2 ring-[#FFF9F2] dark:ring-[#3A2D28] transition-transform hover:scale-[1.03]"
          >
            {userInitial}
          </Link>
        </div>
      </div>
    </header>
  );
};

export default TopBar;

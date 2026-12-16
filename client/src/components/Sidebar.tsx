import {
  ActivityIcon,
  BarChart3Icon,
  BotIcon,
  DumbbellIcon,
  HomeIcon,
  LogOutIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
  UtensilsIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";

const Sidebar = () => {
  const navItems = [
    { path: "/", label: "Dashboard", icon: HomeIcon },
    { path: "/food", label: "Food Log", icon: UtensilsIcon },
    { path: "/activity", label: "Activity Log", icon: ActivityIcon },
    { path: "/coach", label: "Coach", icon: BotIcon },
    { path: "/analyst", label: "Analyst", icon: BarChart3Icon },
    { path: "/profile", label: "Profile", icon: UserIcon },
  ];

  const { theme, toggleTheme } = useTheme();
  const { logout } = useAppContext();

  return (
    <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 min-h-screen bg-gradient-to-b from-[#590907] via-[#4C0807] to-[#3D0808] text-[#F8F1E5] px-4 py-6 border-r border-[#3D0808] transition-colors duration-200">
      {/* Brand Header */}
      <div className="flex items-center gap-3 mb-8 px-2">
        <div className="size-9 rounded-xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
          <DumbbellIcon className="size-5 text-[#FFF9F2]" />
        </div>
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white leading-none">
            FitTrack
          </h1>
          <p className="text-[11px] text-[#E6CBC8] mt-1">
            Track · Improve · Achieve
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex flex-col gap-1" aria-label="Main navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/"}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-200 ${
                isActive
                  ? "bg-white/18 text-white font-semibold shadow-xs ring-1 ring-white/15"
                  : "text-[#E6CBC8] hover:bg-white/10 hover:text-white font-medium"
              }`
            }
          >
            <item.icon className="size-4.5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom Settings, Theme & Logout */}
      <div className="mt-auto pt-5 border-t border-white/15 space-y-1">
        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors duration-200 ${
              isActive
                ? "bg-white/14 text-white font-semibold"
                : "text-[#E6CBC8] hover:bg-white/10 hover:text-white font-medium"
            }`
          }
        >
          <SettingsIcon className="size-4.5 shrink-0" />
          <span>Settings</span>
        </NavLink>

        <button
          type="button"
          onClick={toggleTheme}
          className="flex items-center gap-3 px-3.5 py-2.5 w-full text-sm text-[#E6CBC8] hover:bg-white/10 hover:text-white rounded-xl transition-colors duration-200 cursor-pointer font-medium"
        >
          {theme === "light" ? (
            <MoonIcon className="size-4.5 shrink-0" />
          ) : (
            <SunIcon className="size-4.5 shrink-0 text-[#FBBF24]" />
          )}
          <span>{theme === "light" ? "Dark Mode" : "Light Mode"}</span>
        </button>

        <button
          type="button"
          onClick={logout}
          className="flex items-center gap-3 px-3.5 py-2.5 w-full text-sm font-medium text-[#FFF9F2] hover:bg-white/12 rounded-xl transition-colors duration-200 cursor-pointer"
        >
          <LogOutIcon className="size-4.5 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;

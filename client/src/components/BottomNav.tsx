import {
  ActivityIcon,
  BarChart3Icon,
  BotIcon,
  HomeIcon,
  UserIcon,
  UtensilsIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";

const BottomNav = () => {
  const navItems = [
    { path: "/", label: "Home", icon: HomeIcon },
    { path: "/food", label: "Food", icon: UtensilsIcon },
    { path: "/activity", label: "Activity", icon: ActivityIcon },
    { path: "/coach", label: "Coach", icon: BotIcon },
    { path: "/analyst", label: "Analyst", icon: BarChart3Icon },
    { path: "/profile", label: "Profile", icon: UserIcon },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-[#FFF9F2]/95 dark:bg-[#231B18]/95 backdrop-blur-md border-t border-[#EFE3D5] dark:border-[#3A2D28] px-1.5 sm:px-4 pb-safe lg:hidden transition-colors duration-200"
    >
      <div className="max-w-lg mx-auto grid grid-cols-6 gap-0.5 items-center h-16">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/"}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl transition-all duration-200 min-w-0 ${
                isActive
                  ? "text-[#590907] dark:text-[#F4B4A8] font-semibold bg-[#F5D9CB]/60 dark:bg-[#590907]/35"
                  : "text-[#6E6259] dark:text-[#A89B90] hover:text-[#29231F] dark:hover:text-[#F8F1E5]"
              }`
            }
          >
            <item.icon className="size-4.5 shrink-0" />
            <span className="text-[10px] sm:text-xs font-medium leading-none truncate max-w-full">
              {item.label}
            </span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};

export default BottomNav;

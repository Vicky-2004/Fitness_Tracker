import BottomNav from "../components/BottomNav";
import Sidebar from "../components/Sidebar";
import { Outlet } from "react-router-dom";

const Layout = () => {
  return (
    <div className="flex min-h-screen bg-[#F8F1E5] dark:bg-[#161110]">
      <Sidebar />
      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">
        <Outlet />
        <BottomNav />
      </div>
    </div>
  );
};

export default Layout;

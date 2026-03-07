import BottomNav from "../components/BottomNav";
import Sidebar from "../components/Sidebar";
import { Outlet } from "react-router-dom";

const Layout = () => {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex-1 overflow-y-auto">
        <Outlet />
        <BottomNav />
      </div>
    </div>
  );
};

export default Layout;
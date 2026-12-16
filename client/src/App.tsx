import { Routes, Route } from "react-router-dom";
import Layout from "./pages/Layout";
import Dashboard from "./pages/Dashboard";
import FoodLog from "./pages/FoodLog";
import ActivityLog from "./pages/ActivityLog";
import Profile from "./pages/Profile";
import Coach from "./pages/Coach";
import Analyst from "./pages/Analyst";
import { useAppContext } from "./context/AppContext";
import Login from "./pages/Login";
import Loding from "./components/Loding";
import Onboarding from "./pages/Onboarding";
import { Toaster } from "react-hot-toast";

const App = () => {
  const { user, isUserFetched, onboardingCompleted } = useAppContext();

  if (!user) {
    return isUserFetched ? <Login /> : <Loding />;
  }

  if (!onboardingCompleted) {
    return <Onboarding />;
  }

  return (
    <>
      <Toaster />
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="food" element={<FoodLog />} />
          <Route path="activity" element={<ActivityLog />} />
          <Route path="coach" element={<Coach />} />
          <Route path="analyst" element={<Analyst />} />
          <Route path="profile" element={<Profile />} />
        </Route>
      </Routes>
    </>
  );
};

export default App;
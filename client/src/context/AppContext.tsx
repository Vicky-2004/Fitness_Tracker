import { createContext, useState, useContext, useEffect } from "react";
import {
  initialState,
  type ActivityEntry,
  type FoodEntry,
  type User,
  type Credentials,
  type AppContextType,
} from "../types";
import { useNavigate } from "react-router-dom";
import api from "../configs/api";
import toast from "react-hot-toast";

const AppContext = createContext<AppContextType>(initialState);

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const navigate = useNavigate();

  const [user, setUser] = useState<User>(null);
  const [isUserFetched, setIsUserFetched] = useState(
    localStorage.getItem("token") ? false : true,
  );

  const [onboardingCompleted, setOnboardingCompletedState] = useState<boolean>(
    localStorage.getItem("onboardingCompleted") === "true",
  );

  const [allFoodLogs, setAllFoodLogs] = useState<FoodEntry[]>([]);
  const [allActivityLogs, setAllActivityLogs] = useState<ActivityEntry[]>([]);

  const signup = async (credentials: Credentials) => {
    try {
      const { data } = await api.post("/api/auth/local/register", credentials);

      setUser({ ...data.user, token: data.jwt });

      if (data?.user?.age && data?.user?.weight && data?.user?.goal) {
        setOnboardingCompletedState(true);
        localStorage.setItem("onboardingCompleted", "true");
      }

      localStorage.setItem("token", data.jwt);
      api.defaults.headers.common["Authorization"] = `Bearer ${data.jwt}`;
    } catch (error: any) {
      console.log(error);
      toast.error(error?.response?.data?.error?.message || error?.message);
    }
  };

  const login = async (credentials: Credentials) => {
    try {
      const { data } = await api.post("/api/auth/local", {
        identifier: credentials.email,
        password: credentials.password,
      });

      setUser({ ...data.user, token: data.jwt });

      if (data?.user?.age && data?.user?.weight && data?.user?.goal) {
        setOnboardingCompletedState(true);
        localStorage.setItem("onboardingCompleted", "true");
      }

      localStorage.setItem("token", data.jwt);
      api.defaults.headers.common["Authorization"] = `Bearer ${data.jwt}`;
    } catch (error: any) {
      console.log(error);
      toast.error(error?.response?.data?.error?.message || error?.message);
    }
  };

  const fetchUser = async (token: string) => {
    try {
      const { data } = await api.get("/api/users/me", {
        headers: { Authorization: `Bearer ${token}` },
      });

      setUser({ ...data, token });

      if (data?.age && data?.weight && data?.goal) {
        setOnboardingCompletedState(true);
        localStorage.setItem("onboardingCompleted", "true");
      }

      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    } catch (error: any) {
      console.error("Fetch User Error:", error);

      if (error.response?.status === 401) logout();
    } finally {
      setIsUserFetched(true);
    }
  };

  const fetchFoodLogs = async (token: string) => {
    try {
      const { data } = await api.get("/api/food-logs", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setAllFoodLogs(data);
    } catch (error: any) {
      console.log(error);
      toast.error(error?.response?.data?.error?.message || error?.message);
    }
  };

  const fetchActivityLogs = async (token: string) => {
    try {
      const { data } = await api.get("/api/activity-logs", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setAllActivityLogs(data);
    } catch (error: any) {
      console.log(error);
      toast.error(error?.response?.data?.error?.message || error?.message);
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("onboardingCompleted");
    setUser(null);
    setOnboardingCompletedState(false);
    api.defaults.headers.common["Authorization"] = "";
    navigate("/");
  };

  useEffect(() => {
    const token = localStorage.getItem("token");

    if (token) {
      (async () => {
        await fetchUser(token);
        await fetchFoodLogs(token);
        await fetchActivityLogs(token);
      })();
    } else {
      setIsUserFetched(true);
    }
  }, []);

  const value: AppContextType = {
    user,
    setUser,
    login,
    signup,
    fetchUser,
    isUserFetched,
    logout,
    onboardingCompleted,
    setOnboardingCompleted: (
      value: React.SetStateAction<boolean>,
    ) => {
      const newValue =
        typeof value === "function" ? value(onboardingCompleted) : value;

      setOnboardingCompletedState(newValue);
      localStorage.setItem("onboardingCompleted", String(newValue));
    },
    allFoodLogs,
    setAllFoodLogs,
    allActivityLogs,
    setAllActivityLogs,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useAppContext = () => useContext(AppContext);
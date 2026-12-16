import { createContext, useState, useContext, useEffect, useCallback } from "react";
import {
  initialState,
  type ActivityEntry,
  type FoodEntry,
  type User,
  type Credentials,
  type AppContextType,
} from "../types";
import { useNavigate } from "react-router-dom";
import api, { getApiErrorMessage } from "../configs/api";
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

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("onboardingCompleted");
    setUser(null);
    setAllFoodLogs([]);
    setAllActivityLogs([]);
    setOnboardingCompletedState(false);
    delete api.defaults.headers.common["Authorization"];
    navigate("/");
  }, [navigate]);

  const fetchUserInternal = useCallback(
    async (token: string): Promise<boolean> => {
      try {
        const { data } = await api.get("/api/users/me", {
          headers: { Authorization: `Bearer ${token}` },
        });

        setUser({ ...data, token });

        if (data?.age && data?.weight && data?.goal) {
          setOnboardingCompletedState(true);
          localStorage.setItem("onboardingCompleted", "true");
        } else {
          setOnboardingCompletedState(false);
          localStorage.removeItem("onboardingCompleted");
        }

        api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
        return true;
      } catch (error: unknown) {
        console.error("Fetch User Error:", error);
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 401) {
          logout();
        } else {
          // Preserve token in localStorage across Render Free cold starts / transient outages.
          toast.error(
            getApiErrorMessage(
              error,
              "Unable to reach server. Please retry in a moment.",
            ),
          );
        }
        return false;
      } finally {
        setIsUserFetched(true);
      }
    },
    [logout],
  );

  const fetchUser = useCallback(
    async (token: string): Promise<void> => {
      await fetchUserInternal(token);
    },
    [fetchUserInternal],
  );

  const fetchFoodLogs = useCallback(async (token: string) => {
    try {
      const { data } = await api.get("/api/food-logs", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setAllFoodLogs(data);
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to load food logs"));
    }
  }, []);

  const fetchActivityLogs = useCallback(async (token: string) => {
    try {
      const { data } = await api.get("/api/activity-logs", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setAllActivityLogs(data);
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to load activity logs"));
    }
  }, []);

  const signup = async (credentials: Credentials) => {
    try {
      const { data } = await api.post("/api/auth/register", credentials);

      localStorage.setItem("token", data.jwt);
      api.defaults.headers.common["Authorization"] = `Bearer ${data.jwt}`;
      setUser({ ...data.user, token: data.jwt });
      setAllFoodLogs([]);
      setAllActivityLogs([]);

      if (data?.user?.age && data?.user?.weight && data?.user?.goal) {
        setOnboardingCompletedState(true);
        localStorage.setItem("onboardingCompleted", "true");
      } else {
        setOnboardingCompletedState(false);
        localStorage.removeItem("onboardingCompleted");
      }
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to create account"));
    }
  };

  const login = async (credentials: Credentials) => {
    try {
      const { data } = await api.post("/api/auth/login", {
        email: credentials.email,
        password: credentials.password,
      });

      localStorage.setItem("token", data.jwt);
      api.defaults.headers.common["Authorization"] = `Bearer ${data.jwt}`;
      setUser({ ...data.user, token: data.jwt });

      if (data?.user?.age && data?.user?.weight && data?.user?.goal) {
        setOnboardingCompletedState(true);
        localStorage.setItem("onboardingCompleted", "true");
      } else {
        setOnboardingCompletedState(false);
        localStorage.removeItem("onboardingCompleted");
      }

      await Promise.all([
        fetchFoodLogs(data.jwt),
        fetchActivityLogs(data.jwt),
      ]);
    } catch (error: unknown) {
      console.log(error);
      toast.error(getApiErrorMessage(error, "Failed to sign in"));
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("token");

    if (token) {
      (async () => {
        const loaded = await fetchUserInternal(token);
        if (loaded && localStorage.getItem("token")) {
          await Promise.all([fetchFoodLogs(token), fetchActivityLogs(token)]);
        }
      })();
    } else {
      setIsUserFetched(true);
    }
  }, [fetchUserInternal, fetchFoodLogs, fetchActivityLogs]);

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

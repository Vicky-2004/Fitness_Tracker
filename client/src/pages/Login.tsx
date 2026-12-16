import {
  AtSignIcon,
  DumbbellIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import Card from "../components/ui/Card";

const Login = () => {
  const [state, setState] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { login, signup, user } = useAppContext();
  const { theme, toggleTheme } = useTheme();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const trimmedEmail = email.trim();
    const trimmedUsername = username.trim();

    if (!trimmedEmail) {
      setFormError("Please enter your email address.");
      return;
    }

    if (state === "signup") {
      if (trimmedUsername.length < 3) {
        setFormError("Username must be at least 3 characters long.");
        return;
      }
      if (password.length < 6 || password.length > 72) {
        setFormError("Password must be between 6 and 72 characters.");
        return;
      }
    } else if (!password) {
      setFormError("Please enter your password.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (state === "login") {
        await login({ email: trimmedEmail, password });
      } else {
        await signup({
          username: trimmedUsername,
          email: trimmedEmail,
          password,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (user) {
      navigate("/");
    }
  }, [user, navigate]);

  return (
    <>
      <Toaster />
      <main className="login-page-container">
        {/* Subtle Sage Botanical Corner Accents */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="pointer-events-none absolute -top-10 -left-10 size-56 text-[#DCE8DC] dark:text-[#1A2E23]/60 opacity-80"
        >
          <path
            fill="currentColor"
            d="M42 18C98 16 146 58 158 118C104 128 52 94 42 18ZM12 96C64 88 106 118 116 170C68 176 22 146 12 96Z"
          />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="pointer-events-none absolute -bottom-10 -right-10 size-64 text-[#DCE8DC] dark:text-[#1A2E23]/60 opacity-80 rotate-180"
        >
          <path
            fill="currentColor"
            d="M42 18C98 16 146 58 158 118C104 128 52 94 42 18ZM12 96C64 88 106 118 116 170C68 176 22 146 12 96Z"
          />
        </svg>

        {/* Theme Switcher */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="absolute top-4 right-4 z-10 size-10 rounded-full bg-[#FFF9F2] dark:bg-[#231B18] border border-[#EFE3D5] dark:border-[#3A2D28] text-[#29231F] dark:text-[#F8F1E5] flex items-center justify-center shadow-sm cursor-pointer"
        >
          {theme === "light" ? (
            <MoonIcon className="size-4.5 text-[#590907]" />
          ) : (
            <SunIcon className="size-4.5 text-[#FBBF24]" />
          )}
        </button>

        <Card className="relative z-10 w-full max-w-md p-6 sm:p-8 rounded-3xl">
          {/* FitTrack Branding */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center gap-2.5 mb-2">
              <div className="size-10 rounded-xl bg-[#590907] flex items-center justify-center shadow-sm">
                <DumbbellIcon className="size-5 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-[#590907] dark:text-[#F8F1E5] tracking-tight">
                FitTrack
              </h1>
            </div>
            <p className="text-xs sm:text-sm font-medium text-[#6E6259] dark:text-[#B9ADA2]">
              Track. Improve. Achieve.
            </p>
          </div>

          {/* Segmented Auth Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F8F1E5] dark:bg-[#1B1412] border border-[#E5D6C3] dark:border-[#3A2D28] mb-6">
            {(
              [
                { key: "login", label: "Sign In" },
                { key: "signup", label: "Create Account" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setState(tab.key);
                  setFormError("");
                }}
                className={`py-2 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                  state === tab.key
                    ? "bg-[#590907] text-white shadow-xs"
                    : "text-[#6E6259] dark:text-[#B9ADA2] hover:text-[#29231F] dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            <h2 className="text-lg font-bold text-[#29231F] dark:text-[#F8F1E5]">
              {state === "login" ? "Welcome Back" : "Create Your Account"}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6E6259] dark:text-[#B9ADA2]">
              {state === "login"
                ? "Enter your email and password to open your dashboard."
                : "Start tracking calories, macros, workouts & AI coaching."}
            </p>

            {state === "signup" && (
              <div className="mt-4">
                <label className="font-medium text-sm text-[#29231F] dark:text-[#D5C9BE]">
                  Username
                </label>
                <div className="relative mt-1.5">
                  <AtSignIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C7B6E] size-4.5" />
                  <input
                    onChange={(e) => setUsername(e.target.value)}
                    value={username}
                    type="text"
                    placeholder="Choose a username (min 3 chars)"
                    className="login-input"
                    required
                  />
                </div>
              </div>
            )}

            <div className="mt-4">
              <label className="font-medium text-sm text-[#29231F] dark:text-[#D5C9BE]">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <MailIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C7B6E] size-4.5" />
                <input
                  onChange={(e) => setEmail(e.target.value)}
                  value={email}
                  type="email"
                  placeholder="Enter your email"
                  className="login-input"
                  required
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="font-medium text-sm text-[#29231F] dark:text-[#D5C9BE]">
                Password
              </label>
              <div className="relative mt-1.5">
                <LockIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8C7B6E] size-4.5" />
                <input
                  onChange={(e) => setPassword(e.target.value)}
                  value={password}
                  placeholder="Enter your password"
                  className="login-input pr-10"
                  required
                  type={showPassword ? "text" : "password"}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C7B6E] hover:text-[#590907] dark:hover:text-[#F4B4A8] cursor-pointer"
                  onClick={() => setShowPassword((p) => !p)}
                >
                  {showPassword ? (
                    <EyeOffIcon size={17} />
                  ) : (
                    <EyeIcon size={17} />
                  )}
                </button>
              </div>
            </div>

            {formError && (
              <p className="mt-3 text-xs sm:text-sm text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="login-button"
            >
              {isSubmitting
                ? state === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : state === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>

            {state === "login" ? (
              <p className="text-center pt-5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setState("signup");
                    setFormError("");
                  }}
                  className="ml-1 font-semibold cursor-pointer text-[#590907] dark:text-[#F4B4A8] hover:underline"
                >
                  Sign Up
                </button>
              </p>
            ) : (
              <p className="text-center pt-5 text-sm text-[#6E6259] dark:text-[#B9ADA2]">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setState("login");
                    setFormError("");
                  }}
                  className="ml-1 font-semibold cursor-pointer text-[#590907] dark:text-[#F4B4A8] hover:underline"
                >
                  Sign In
                </button>
              </p>
            )}
          </form>
        </Card>
      </main>
    </>
  );
};

export default Login;

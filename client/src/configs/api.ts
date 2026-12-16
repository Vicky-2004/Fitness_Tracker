import axios from "axios";

const configuredBaseUrl = (import.meta.env.VITE_API_URL || "").trim();

if (import.meta.env.PROD && !configuredBaseUrl) {
  throw new Error(
    "VITE_API_URL is required in production builds. Configure it in your deployment environment variables.",
  );
}

const rawBaseUrl = configuredBaseUrl || "http://localhost:8000";

const api = axios.create({
  baseURL: rawBaseUrl.replace(/\/+$/, ""),
  timeout: 60000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface ValidationErrorItem {
  loc?: Array<string | number>;
  msg?: string;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong",
): string {
  if (axios.isAxiosError(error)) {
    if (error.code === "ECONNABORTED") {
      return "Request timed out. The server may be waking up—please try again in a moment.";
    }

    if (!error.response) {
      return "Cannot reach the server right now. If hosted on a free tier, it may be waking up—please retry shortly.";
    }

    const data = error.response?.data as
      | {
          detail?: string | ValidationErrorItem[];
          error?: { message?: string };
          message?: string;
        }
      | undefined;

    if (typeof data?.detail === "string" && data.detail.trim()) {
      return data.detail;
    }

    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      const first = data.detail[0];
      const field = first?.loc?.[first.loc.length - 1];
      if (first?.msg) {
        return field ? `${String(field)}: ${first.msg}` : first.msg;
      }
    }

    if (data?.error?.message) {
      return data.error.message;
    }

    if (data?.message) {
      return data.message;
    }

    return error.message || fallback;
  }

  if (error instanceof Error) {
    return error.message || fallback;
  }

  return fallback;
}

export default api;

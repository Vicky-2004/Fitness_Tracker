import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppContext } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";

const CaloriesChart = () => {
  const { allActivityLogs, allFoodLogs } = useAppContext();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const data = useMemo(() => {
    const rows = [];
    const today = new Date();

    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setUTCDate(today.getUTCDate() - i);
      const dateString = date.toISOString().split("T")[0];
      const dayName = date.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      });

      const dailyFood = allFoodLogs.filter(
        (log) => log.createdAt?.split("T")[0] === dateString,
      );
      const dailyActivity = allActivityLogs.filter(
        (log) => log.createdAt?.split("T")[0] === dateString,
      );

      const intake = dailyFood.reduce((sum, item) => sum + item.calories, 0);
      const burn = dailyActivity.reduce(
        (sum, item) => sum + (item.calories || 0),
        0,
      );

      rows.push({
        name: dayName,
        Intake: intake,
        Burn: burn,
        date: dateString,
      });
    }
    return rows;
  }, [allActivityLogs, allFoodLogs]);

  return (
    <div className="w-full h-[230px] sm:h-[260px] mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="ftIntakeFill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor={isDark ? "#4ADE80" : "#3D9A6B"}
                stopOpacity={0.28}
              />
              <stop
                offset="95%"
                stopColor={isDark ? "#4ADE80" : "#3D9A6B"}
                stopOpacity={0.02}
              />
            </linearGradient>
            <linearGradient id="ftBurnFill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor={isDark ? "#F59E0B" : "#D97724"}
                stopOpacity={0.22}
              />
              <stop
                offset="95%"
                stopColor={isDark ? "#F59E0B" : "#D97724"}
                stopOpacity={0.02}
              />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={isDark ? "#3A2D28" : "#EADFD0"}
          />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fill: isDark ? "#B9ADA2" : "#6E6259", fontSize: 12 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: isDark ? "#B9ADA2" : "#6E6259", fontSize: 12 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? "#231B18" : "#FFF9F2",
              borderRadius: "12px",
              border: `1px solid ${isDark ? "#3A2D28" : "#EFE3D5"}`,
              color: isDark ? "#F8F1E5" : "#29231F",
              boxShadow: "0 8px 24px rgba(41, 35, 31, 0.14)",
            }}
          />
          <Legend
            iconType="circle"
            wrapperStyle={{ paddingTop: "8px", fontSize: "12px" }}
          />
          <Area
            type="monotone"
            dataKey="Intake"
            name="Calories In"
            stroke={isDark ? "#4ADE80" : "#3D9A6B"}
            strokeWidth={2.5}
            fillOpacity={1}
            fill="url(#ftIntakeFill)"
            activeDot={{ r: 5 }}
          />
          <Area
            type="monotone"
            dataKey="Burn"
            name="Calories Burned"
            stroke={isDark ? "#F59E0B" : "#D97724"}
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#ftBurnFill)"
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default CaloriesChart;

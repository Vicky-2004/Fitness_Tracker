import React from "react";
import { Info } from "lucide-react";
import Tooltip from "./Tooltip";

interface SliderProps {
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  unit?: string;
  infoText?: string;
}

const Slider: React.FC<SliderProps> = ({
  label,
  min = 0,
  max = 100,
  step = 1,
  value,
  onChange,
  className = "",
  unit = "",
  infoText,
}) => {
  const safeSpan = max > min ? max - min : 1;
  const percentage = Math.min(
    Math.max(((value - min) / safeSpan) * 100, 0),
    100,
  );

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <div className="flex justify-between items-center mb-2 gap-2">
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-[#29231F] dark:text-[#D5C9BE]">
              {label}
            </label>
            {infoText && (
              <Tooltip content={infoText}>
                <Info className="size-4 text-[#7D7166] hover:text-[#590907] dark:hover:text-[#F4B4A8] cursor-help transition-colors" />
              </Tooltip>
            )}
          </div>
          <span className="text-sm font-semibold text-[#590907] dark:text-[#F4B4A8] shrink-0">
            {value} {unit}
          </span>
        </div>
      )}
      <div className="relative w-full h-2 bg-[#E5D6C3] dark:bg-[#3A2D28] rounded-full cursor-pointer">
        <div
          className="absolute top-0 left-0 h-full bg-[#590907] dark:bg-[#C85A50] rounded-full"
          style={{ width: `${percentage}%` }}
        />

        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute w-full h-full opacity-0 cursor-pointer z-10"
        />

        <div
          className="absolute top-1/2 -translate-y-1/2 size-4 bg-[#FFF9F2] border-2 border-[#590907] dark:border-[#C85A50] rounded-full shadow-md pointer-events-none transition-transform duration-75 ease-out"
          style={{ left: `calc(${percentage}% - 8px)` }}
        />
      </div>
    </div>
  );
};

export default Slider;

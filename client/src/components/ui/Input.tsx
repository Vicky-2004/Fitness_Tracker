import React from "react";

interface InputProps {
  label?: string;
  type?: React.HTMLInputTypeAttribute;
  value: string | number;
  onChange: (value: string | number) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
}

export default function Input({
  label,
  type = "text",
  value,
  onChange,
  placeholder = "",
  className = "",
  required = false,
  min,
  max,
  step,
}: InputProps) {
  const displayValue =
    type === "number" && typeof value === "number" && Number.isNaN(value)
      ? ""
      : value;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-sm font-medium text-[#29231F] dark:text-[#D5C9BE]">
          {label}
          {required && <span className="text-[#B91C1C] dark:text-[#F87171] ml-1">*</span>}
        </label>
      )}
      <input
        type={type}
        value={displayValue}
        onChange={(e) =>
          onChange(type === "number" ? parseFloat(e.target.value) : e.target.value)
        }
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        className="w-full px-4 py-2.5 rounded-xl border border-[#E5D6C3] dark:border-[#44352F] bg-[#FFF9F2] dark:bg-[#1B1412] text-[#29231F] dark:text-[#F8F1E5] placeholder-[#8C7B6E] dark:placeholder-[#8F8175] text-sm focus:outline-none focus:ring-2 focus:ring-[#590907] dark:focus:ring-[#C85A50] focus:border-transparent transition-all duration-200"
      />
    </div>
  );
}

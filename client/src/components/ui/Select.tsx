import React from "react";
import { ChevronDownIcon } from "lucide-react";

interface SelectOption {
  value: string | number;
  label: string;
}

interface SelectProps {
  label?: string;
  value: string | number;
  onChange: (value: string | number) => void;
  options?: SelectOption[];
  className?: string;
  required?: boolean;
  placeholder?: string;
}

export default function Select({
  label,
  value,
  onChange,
  options = [],
  className = "",
  required = false,
  placeholder = "Select an option",
}: SelectProps) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-sm font-medium text-[#29231F] dark:text-[#D5C9BE]">
          {label}
          {required && <span className="text-[#B91C1C] dark:text-[#F87171] ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          value={value}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            onChange(e.target.value)
          }
          className="w-full px-4 py-2.5 rounded-xl border border-[#E5D6C3] dark:border-[#44352F] bg-[#FFF9F2] dark:bg-[#1B1412] text-[#29231F] dark:text-[#F8F1E5] text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-[#590907] dark:focus:ring-[#C85A50] focus:border-transparent transition-all duration-200 cursor-pointer"
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="absolute right-3.5 top-1/2 -translate-y-1/2 size-4.5 text-[#7D7166] pointer-events-none" />
      </div>
    </div>
  );
}

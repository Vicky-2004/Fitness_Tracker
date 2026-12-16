import React from "react";

interface ButtonProps {
  children: React.ReactNode;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
}

export default function Button({
  children,
  onClick,
  variant = "primary",
  className = "",
  type = "button",
  disabled = false,
}: ButtonProps) {
  const baseStyles =
    "px-4 sm:px-5 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#FFF9F2] dark:focus:ring-offset-[#161110] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

  const variants = {
    primary:
      "bg-[#590907] text-[#FFF9F2] hover:bg-[#3D0808] focus:ring-[#590907] active:scale-[0.98] shadow-sm",
    secondary:
      "bg-[#F3E7D8] dark:bg-[#2D231E] text-[#29231F] dark:text-[#F8F1E5] border border-[#E5D6C3] dark:border-[#44352F] hover:bg-[#EAD9C3] dark:hover:bg-[#3A2D28] focus:ring-[#8C6D59]",
    danger:
      "bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300 border border-red-200/80 dark:border-red-900/50 hover:bg-red-100 dark:hover:bg-red-900/55 focus:ring-red-400",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${baseStyles} ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

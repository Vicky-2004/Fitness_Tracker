import { type ReactNode } from "react";

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
}

export default function Tooltip({ content, children }: TooltipProps) {
  return (
    <div className="relative group flex items-center">
      {children}
      <div className="absolute bottom-full mb-2 hidden group-hover:block w-52 p-2.5 bg-[#29231F] dark:bg-[#3A2D28] text-[#FFF9F2] border border-[#44352F] text-xs rounded-xl shadow-lg z-50 left-1/2 -translate-x-1/2 text-center pointer-events-none">
        {content}
      </div>
    </div>
  );
}

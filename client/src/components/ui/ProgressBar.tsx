export default function ProgressBar({
  value,
  max = 100,
  className = "",
  fillClassName = "bg-[#3D9A6B]",
}: {
  value: number;
  max?: number;
  className?: string;
  fillClassName?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const percentage = Math.min(
    Math.max(Math.round((value / safeMax) * 100), 0),
    100,
  );
  const isOverLimit = max > 0 && value > max;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="w-full bg-[#E8DFD3] dark:bg-[#3A2D28] rounded-full overflow-hidden h-2.5">
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${
            isOverLimit ? "bg-[#B91C1C] dark:bg-[#EF4444]" : fillClassName
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

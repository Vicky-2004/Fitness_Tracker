import { Loader2Icon } from "lucide-react";

const Loding = () => {
  return (
    <div className="flex h-screen items-center justify-center bg-[#F8F1E5] dark:bg-[#161110]">
      <div className="flex flex-col items-center gap-3">
        <Loader2Icon className="size-8 animate-spin text-[#590907] dark:text-[#F4B4A8]" />
        <p className="text-xs font-medium text-[#6E6259] dark:text-[#B9ADA2]">
          Loading FitTrack...
        </p>
      </div>
    </div>
  );
};

export default Loding;

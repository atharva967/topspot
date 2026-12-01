import { Globe } from "lucide-react";
import type { RegionCode } from "@/server/config/regions";

/** Drawn flag (flag emoji don't render on Windows). */
export function RegionFlag({ region, className = "h-3 w-[18px]" }: { region: RegionCode; className?: string }) {
  if (region === "global") return <Globe className="inline-block size-3.5 align-[-2px]" aria-hidden />;
  return (
    <svg viewBox="0 0 18 12" className={`inline-block overflow-hidden rounded-[2px] align-[-1px] ${className}`} aria-hidden>
      <rect width="18" height="4" fill="#FF9933" />
      <rect y="4" width="18" height="4" fill="#FFFFFF" />
      <rect y="8" width="18" height="4" fill="#138808" />
      <circle cx="9" cy="6" r="1.5" fill="none" stroke="#000080" strokeWidth="0.5" />
    </svg>
  );
}

"use client";

import { useEffect, useState } from "react";
import { REGIONS, type RegionCode } from "@/server/config/regions";
import { msUntilReset } from "@/server/ranking/windows";

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

/** Time left until the region's "Today" board resets (00:00 IST / 00:00 UTC). */
export function ResetCountdown({ region, className }: { region: RegionCode; className?: string }) {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(msUntilReset(REGIONS[region]));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [region]);
  return (
    <span className={className} suppressHydrationWarning>
      {ms === null ? "--:--:--" : fmt(ms)}
    </span>
  );
}

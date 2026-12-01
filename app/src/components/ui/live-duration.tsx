"use client";

import { useEffect, useState } from "react";
import { duration } from "@/lib/format";

/** "3d 4h" since `since`, ticking every 30 s. Server and client may differ by a minute → suppressHydrationWarning. */
export function LiveDuration({ since, className }: { since: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return (
    <b className={className} suppressHydrationWarning>
      {duration(since, now)}
    </b>
  );
}

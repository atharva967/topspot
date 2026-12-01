"use client";

import { Zap } from "lucide-react";
import { useState } from "react";
import type { RegionCode } from "@/server/config/regions";

/** DEV ONLY floating button: simulate someone else bidding, to watch the board animate. */
export function DevBidButton({ region }: { region: RegionCode }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/dev/random-bid?region=${region}`, { method: "POST" }).catch(() => null);
        window.dispatchEvent(new Event("topspot:refresh"));
        setBusy(false);
      }}
      aria-label="Simulate a bid (dev)"
      className="fixed right-3 bottom-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-dashed border-amber-500 bg-amber-50 p-2.5 sm:right-4 sm:bottom-4 sm:px-3 sm:py-2 text-xs font-semibold text-amber-800 shadow-lg transition hover:bg-amber-100 disabled:opacity-60 dark:bg-amber-950 dark:text-amber-200"
      title="Dev only — sends a simulated payment through the real webhook pipeline"
    >
      <Zap className="size-3.5" />
      <span className="hidden sm:inline">{busy ? "Bidding…" : "Simulate a bid (dev)"}</span>
    </button>
  );
}

"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type Phase = "idle" | "loading" | "done";

/**
 * Thin progress bar at the top of the screen: appears the instant you tap any internal link and finishes
 * when the new page is on screen. Navigations are usually ~0.3 s, but on a slow phone connection this is the
 * difference between "nothing happened" and "it's loading".
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const routeKey = `${pathname}?${search.toString()}`;
  const [phase, setPhase] = useState<Phase>("idle");
  const [seenKey, setSeenKey] = useState(routeKey);

  // The route changed → the navigation finished.
  if (seenKey !== routeKey) {
    setSeenKey(routeKey);
    if (phase === "loading") setPhase("done");
  }

  useEffect(() => {
    if (phase === "done") {
      const t = setTimeout(() => setPhase("idle"), 250);
      return () => clearTimeout(t);
    }
    if (phase === "loading") {
      const t = setTimeout(() => setPhase("idle"), 12_000); // never get stuck (cancelled/failed navigation)
      return () => clearTimeout(t);
    }
  }, [phase]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page / #anchor
      if (/^\/(go|api|badge)\//.test(url.pathname) || url.pathname.endsWith(".csv") || url.pathname.endsWith(".svg")) return;
      setPhase("loading");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]">
      <div
        className="h-full bg-gradient-to-r from-accent to-accent-2 shadow-[0_0_8px_var(--accent-glow)]"
        style={{
          width: phase === "idle" ? "0%" : phase === "loading" ? "80%" : "100%",
          opacity: phase === "idle" ? 0 : 1,
          transition:
            phase === "loading" ? "width 2.5s cubic-bezier(0.1, 0.7, 0.3, 1), opacity 0.1s" : phase === "done" ? "width 0.15s ease-out, opacity 0.25s 0.1s" : "none",
        }}
      />
    </div>
  );
}

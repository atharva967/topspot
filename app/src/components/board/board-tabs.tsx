"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { CalendarClock, MapPin, Trophy } from "lucide-react";
import { CITY_NAMES, INDIA_CITIES, type RegionCode } from "@/server/config/regions";
import { ResetCountdown } from "@/components/ui/countdown";
import { boardPath, type ScopeLink } from "@/lib/paths";
import { cn } from "@/lib/cn";

export interface CategoryChip {
  slug: string;
  name: string;
  emoji: string;
}

export function BoardTabs({
  region,
  scope,
  window,
  categories,
}: {
  region: RegionCode;
  scope: ScopeLink;
  window: "all" | "today";
  categories: CategoryChip[];
}) {
  const sameScope = (s: ScopeLink) => s.type === scope.type && (s.type === "region" || ("slug" in s && "slug" in scope && s.slug === scope.slug));

  const tab = (w: "all" | "today", label: React.ReactNode, icon: React.ReactNode) => {
    const active = window === w;
    return (
      <Link
        href={boardPath(region, scope, w)}
        scroll={false}
        aria-current={active ? "page" : undefined}
        className={cn("relative flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors", active ? "text-bg" : "text-muted hover:text-fg")}
      >
        {active && <motion.span layoutId="window-pill" className="absolute inset-0 -z-10 rounded-full bg-fg" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        {icon}
        {label}
      </Link>
    );
  };

  const chip = (s: ScopeLink, label: React.ReactNode, key: string) => {
    const active = sameScope(s);
    return (
      <Link
        key={key}
        href={boardPath(region, s, window)}
        scroll={false}
        aria-current={active ? "page" : undefined}
        className={cn(
          "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap transition",
          active ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line text-muted hover:border-line-strong hover:text-fg",
        )}
      >
        {label}
      </Link>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="isolate flex rounded-full border border-line bg-elev p-1">
          {tab("all", "All-time", <Trophy className="size-4" />)}
          {tab(
            "today",
            <>
              Today
              <ResetCountdown region={region} className="tabular rounded-full bg-accent-soft px-2 py-0.5 font-mono text-xs text-accent" />
            </>,
            <CalendarClock className="size-4" />,
          )}
        </div>
        <p className="text-xs text-muted">
          {window === "today" ? `Resets at midnight ${region === "in" ? "IST" : "UTC"} — every day is a new race.` : "Everything ever paid. Never expires."}
        </p>
      </div>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {chip({ type: "region" }, "All categories", "all")}
        {categories.map((c) => chip({ type: "category", slug: c.slug }, `${c.emoji} ${c.name}`, c.slug))}
      </div>
      {region === "in" && (
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
          <MapPin className="size-4 shrink-0 text-muted" />
          {INDIA_CITIES.map((c) => chip({ type: "city", slug: c }, CITY_NAMES[c], `city-${c}`))}
        </div>
      )}
    </div>
  );
}

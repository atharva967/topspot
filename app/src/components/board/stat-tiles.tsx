"use client";

import { useCallback } from "react";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { money } from "@/lib/format";
import { useLiveBoard } from "./live-board-context";

export function StatTiles() {
  const { view, region } = useLiveBoard();
  const fmt = useCallback((n: number) => money(n, region), [region]);
  const fmtCount = useCallback((n: number) => n.toLocaleString(region === "in" ? "en-IN" : "en-US"), [region]);
  const tiles = [
    { label: "Raised on this board", value: view.stats.raisedUnits, format: fmt },
    { label: "Raised today", value: view.stats.raisedTodayUnits, format: fmt },
    { label: "Listings competing", value: view.stats.listings, format: fmtCount },
    { label: "Current top bid", value: view.stats.topUnits ?? 0, format: fmt },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <motion.div
          key={t.label}
          initial={false}
          className="rounded-2xl border border-line bg-elev px-4 py-3"
        >
          <AnimatedNumber value={t.value} format={t.format} className="tabular block font-mono text-xl font-bold sm:text-2xl" />
          <span className="text-xs text-muted">{t.label}</span>
        </motion.div>
      ))}
    </div>
  );
}

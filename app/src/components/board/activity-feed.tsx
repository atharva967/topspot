"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Crown, Radio, Sparkles, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import type { ActivityItem } from "@/server/boards/view";
import type { RegionCode } from "@/server/config/regions";
import { ListingLogo } from "@/components/ui/logo";
import { money, timeAgo } from "@/lib/format";
import { useLiveBoard } from "./live-board-context";

function describe(item: ActivityItem, region: RegionCode): { icon: React.ReactNode; text: React.ReactNode } {
  const amt = item.amountUnits !== null ? <b className="text-fg">{money(item.amountUnits, region)}</b> : null;
  const name = <b className="text-fg">{item.listing.title}</b>;
  switch (item.type) {
    case "took_first":
      return {
        icon: <Crown className="size-3.5 text-[var(--gold-2)]" />,
        text: (
          <>
            {name} took <b className="text-fg">#1</b> {item.boardKey?.includes(":today:") ? "today" : "all-time"}
            {item.other && <> from {item.other.title}</>}
          </>
        ),
      };
    case "raise":
      return { icon: <ArrowUp className="size-3.5 text-up" />, text: <>{name} raised by {amt}</> };
    case "new_listing":
      return { icon: <Sparkles className="size-3.5 text-accent" />, text: <>{name} joined with {amt}</> };
    default:
      return { icon: <Zap className="size-3.5 text-accent" />, text: <>{name} bid {amt}</> };
  }
}

export function ActivityFeed() {
  const { feed, region, live } = useLiveBoard();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <section className="rounded-3xl border border-line bg-elev p-4">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold">
        <Radio className="size-4 text-accent" />
        Live activity
        <span className="ml-auto flex items-center gap-1.5 text-xs font-medium text-muted" title={live ? "Updates arrive instantly" : "Reconnecting — refreshing every few seconds"}>
          <span className={live ? "size-2 animate-pulse-dot rounded-full bg-up" : "size-2 rounded-full bg-faint"} /> {live ? "live" : "connecting"}
        </span>
      </h2>
      {feed.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No bids yet. Yours could be the first.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          <AnimatePresence initial={false}>
            {feed.map((item) => {
              const d = describe(item, region);
              return (
                <motion.li
                  key={item.id}
                  layout
                  initial={{ opacity: 0, x: -12, height: 0 }}
                  animate={{ opacity: 1, x: 0, height: "auto" }}
                  exit={{ opacity: 0 }}
                  transition={{ type: "spring", stiffness: 400, damping: 34 }}
                >
                  <Link href={`/p/${item.listing.slug}`} className="flex items-start gap-2.5 rounded-xl p-2 transition hover:bg-sunken">
                    <span className="relative mt-0.5">
                      <ListingLogo src={item.listing.logoUrl} name={item.listing.title} size={30} className="rounded-lg" />
                      <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full border border-line bg-elev">{d.icon}</span>
                    </span>
                    <span className="min-w-0 text-sm leading-snug text-muted">
                      {d.text}
                      <span className="block text-xs text-faint" suppressHydrationWarning>
                        {timeAgo(item.at, now)}
                      </span>
                    </span>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

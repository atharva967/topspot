"use client";

import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ArrowDown, ArrowUp, ArrowUpRight, Crown, Loader2, MapPin, MousePointerClick, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import type { BoardRow } from "@/server/boards/view";
import { CITY_NAMES, type CitySlug, type RegionCode } from "@/server/config/regions";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { ListingLogo } from "@/components/ui/logo";
import { compactCount, cpc, money } from "@/lib/format";
import { LiveDuration } from "@/components/ui/live-duration";
import { cn } from "@/lib/cn";
import { requestClaim, useLiveBoard, type Movement } from "./live-board-context";

const spring = { type: "spring" as const, stiffness: 420, damping: 36, mass: 0.8 };

export function Leaderboard() {
  const { view, movement, loadMore, loadingMore, region } = useLiveBoard();
  const fmt = useCallback((n: number) => money(n, region), [region]);
  const podium = view.rows.slice(0, 3);
  const rest = view.rows.slice(3);

  if (view.rows.length === 0) return <EmptyBoard takeFirst={view.stats.takeFirstUnits} region={region} />;

  return (
    <LayoutGroup id={view.key}>
      <Podium rows={podium} fmt={fmt} region={region} boardKey={view.key} takeNext={podium.length < 3 ? view.stats.takeFirstUnits : null} />
      {rest.length > 0 && (
        <ol className="mt-6 space-y-2" aria-label="Leaderboard">
          <AnimatePresence initial={false} mode="popLayout">
            {rest.map((row) => (
              <Row key={row.listingId} row={row} move={movement.get(row.listingId)} fmt={fmt} region={region} boardKey={view.key} />
            ))}
          </AnimatePresence>
        </ol>
      )}
      {view.rows.length < view.total && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-muted transition hover:border-line-strong hover:text-fg disabled:opacity-60"
          >
            {loadingMore && <Loader2 className="size-4 animate-spin" />}
            Show more · {view.total - view.rows.length} left
          </button>
        </div>
      )}
    </LayoutGroup>
  );
}

// ---------------------------------------------------------------------------

const MEDAL = {
  1: "from-[var(--gold-1)] to-[var(--gold-2)] text-[#5b3d00]",
  2: "from-[var(--silver-1)] to-[var(--silver-2)] text-[#2f3640]",
  3: "from-[var(--bronze-1)] to-[var(--bronze-2)] text-[#4a2410]",
} as const;

function Medal({ rank, className }: { rank: 1 | 2 | 3; className?: string }) {
  return (
    <span className={cn("grid place-items-center rounded-full bg-gradient-to-br font-display font-extrabold shadow-sm ring-2 ring-white/60", MEDAL[rank], className)}>
      {rank}
    </span>
  );
}

function Podium({
  rows,
  fmt,
  region,
  boardKey,
  takeNext,
}: {
  rows: BoardRow[];
  fmt: (n: number) => string;
  region: RegionCode;
  boardKey: string;
  takeNext: number | null;
}) {
  const { newLeaderId } = useLiveBoard();
  const firstRef = useRef<HTMLDivElement>(null);

  // Celebrate a new #1 that happened while watching.
  useEffect(() => {
    if (!newLeaderId || newLeaderId !== rows[0]?.listingId || !firstRef.current) return;
    const r = firstRef.current.getBoundingClientRect();
    void confetti({
      particleCount: 90,
      spread: 75,
      startVelocity: 38,
      origin: { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + 40) / window.innerHeight },
      colors: ["#f7c948", "#e8a317", "#ffffff", getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f26b1d"],
      disableForReducedMotion: true,
    });
  }, [newLeaderId, rows]);

  const [first, second, third] = rows;
  const slot = (row: BoardRow | undefined, rank: 1 | 2 | 3) =>
    row ? (
      <PodiumCard key={row.listingId} row={row} rank={rank} fmt={fmt} region={region} boardKey={boardKey} innerRef={rank === 1 ? firstRef : undefined} />
    ) : (
      <OpenSpot key={`open-${rank}`} rank={rank} price={takeNext} fmt={fmt} />
    );

  return (
    // Phones: #1 full width, #2 and #3 side by side underneath. md+: classic podium (#2 · #1 · #3).
    <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-[1fr_1.18fr_1fr]">
      <div className="order-2 min-w-0 md:order-1">{slot(second, 2)}</div>
      <div className="order-1 col-span-2 min-w-0 md:order-2 md:col-span-1">{slot(first, 1)}</div>
      <div className="order-3 min-w-0">{slot(third, 3)}</div>
    </div>
  );
}

function PodiumCard({
  row,
  rank,
  fmt,
  region,
  boardKey,
  innerRef,
}: {
  row: BoardRow;
  rank: 1 | 2 | 3;
  fmt: (n: number) => string;
  region: RegionCode;
  boardKey: string;
  innerRef?: React.Ref<HTMLDivElement>;
}) {
  const isFirst = rank === 1;
  return (
    <motion.div
      ref={innerRef}
      layout
      layoutId={`card-${row.listingId}`}
      initial={false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className={cn(
        "group relative flex h-full min-w-0 flex-col rounded-3xl",
        isFirst ? "shimmer-border p-5 shadow-[0_20px_60px_-20px_var(--accent-glow)] md:min-h-[300px] md:p-6" : "border border-line bg-elev p-3.5 sm:p-5 md:min-h-[250px]",
      )}
    >
      {isFirst && (
        <Crown className="absolute -top-5 left-1/2 size-10 -translate-x-1/2 animate-float fill-[var(--gold-1)] text-[var(--gold-2)] drop-shadow" aria-hidden />
      )}
      <div className="flex items-start justify-between gap-3">
        <Medal rank={rank} className={isFirst ? "size-10 text-lg" : "size-8 text-sm"} />
        <a
          href={`/go/${row.slug}?b=${encodeURIComponent(boardKey)}`}
          target="_blank"
          rel="sponsored noopener"
          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-muted transition hover:border-line-strong hover:text-fg"
        >
          Visit <ArrowUpRight className="size-3" />
        </a>
      </div>
      <Link href={`/p/${row.slug}`} className={cn("mt-4 flex min-w-0 gap-3", isFirst ? "items-center" : "flex-col items-start sm:flex-row sm:items-center")}>
        <ListingLogo src={row.logoUrl} name={row.title} size={isFirst ? 60 : 44} />
        <div className="w-full min-w-0">
          <h3 className={cn("truncate font-display font-bold tracking-tight group-hover:underline", isFirst ? "text-xl md:text-2xl" : "text-base sm:text-lg")}>{row.title}</h3>
          <div className={isFirst ? undefined : "hidden sm:block"}>
            <Meta row={row} region={region} />
          </div>
        </div>
      </Link>
      {row.tagline && <p className={cn("mt-3 line-clamp-2 text-sm text-muted", !isFirst && "hidden sm:block")}>{row.tagline}</p>}
      <div className="mt-auto pt-3 sm:pt-4">
        <AnimatedNumber
          value={row.scoreUnits}
          format={fmt}
          className={cn("tabular block font-mono font-bold tracking-tight", isFirst ? "text-4xl text-gradient" : "text-xl sm:text-2xl")}
        />
        {isFirst && row.heldFirstSince && (
          <p className="mt-1 text-xs text-muted">
            👑 Held #1 for <LiveDuration since={row.heldFirstSince} className="text-fg" />
            {row.timesTookFirst > 1 && ` · took #1 ${row.timesTookFirst}×`}
          </p>
        )}
        <TakeButton rank={rank} price={row.takeThisSpotUnits} fmt={fmt} primary={isFirst} region={region} />
      </div>
    </motion.div>
  );
}

function OpenSpot({ rank, price, fmt }: { rank: 1 | 2 | 3; price: number | null; fmt: (n: number) => string }) {
  return (
    <motion.button
      layout
      type="button"
      onClick={() => price && requestClaim(price)}
      initial={false}
      className="flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-line p-6 text-center text-muted transition hover:border-accent hover:text-accent md:min-h-[250px]"
    >
      <Medal rank={rank} className="size-8 text-sm opacity-60" />
      <span className="font-display text-lg font-bold">#{rank} is open</span>
      <span className="text-sm">Claim it{price ? ` from ${fmt(price)}` : ""}</span>
    </motion.button>
  );
}

function TakeButton({ rank, price, fmt, primary, region }: { rank: number; price: number; fmt: (n: number) => string; primary?: boolean; region: RegionCode }) {
  return (
    <button
      type="button"
      onClick={() => requestClaim(price)}
      data-region={region}
      className={cn(
        "mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl py-2.5 font-semibold transition active:scale-[0.98]",
        primary
          ? "bg-gradient-to-r from-accent to-accent-2 px-4 text-sm text-accent-fg shadow-[0_8px_24px_-8px_var(--accent-glow)] hover:brightness-110"
          : "border border-line bg-bg px-2 text-xs hover:border-accent hover:text-accent sm:px-4 sm:text-sm",
      )}
    >
      {primary ? (
        <span>
          Take #{rank} for {fmt(price)}
        </span>
      ) : (
        // Narrow podium cards on phones get the short label.
        <>
          <span className="sm:hidden">
            Take #{rank} · {fmt(price)}
          </span>
          <span className="hidden sm:inline">
            Take #{rank} for {fmt(price)}
          </span>
        </>
      )}
    </button>
  );
}

function Meta({ row, region }: { row: BoardRow; region: RegionCode }) {
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
      {row.category && (
        <span>
          {row.category.emoji} {row.category.name}
        </span>
      )}
      {row.city && (
        <span className="inline-flex items-center gap-0.5">
          <MapPin className="size-3" />
          {CITY_NAMES[row.city as CitySlug] ?? row.city}
        </span>
      )}
      {row.timesRaised > 0 && <span>raised {row.timesRaised}×</span>}
      {row.clicks > 0 && (
        <span className="inline-flex items-center gap-0.5" title="Real visitor clicks from this board region (bots and repeat clicks not counted)">
          <MousePointerClick className="size-3" />
          {compactCount(row.clicks)} {row.clicks === 1 ? "click" : "clicks"}
          {row.cpcUnits !== null && <span className="text-faint">· {cpc(row.cpcUnits, region)}/click</span>}
        </span>
      )}
    </p>
  );
}

// ---------------------------------------------------------------------------

function MoveChip({ move }: { move: Movement | undefined }) {
  return (
    <AnimatePresence>
      {move !== undefined && (
        <motion.span
          initial={{ opacity: 0, scale: 0.6, y: 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.6 }}
          className={cn(
            "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold",
            move === "new" ? "bg-accent-soft text-accent" : move > 0 ? "bg-up/10 text-up" : "bg-down/10 text-down",
          )}
        >
          {move === "new" ? (
            <>
              <Sparkles className="size-3" /> NEW
            </>
          ) : move > 0 ? (
            <>
              <ArrowUp className="size-3" />
              {move}
            </>
          ) : (
            <>
              <ArrowDown className="size-3" />
              {-move}
            </>
          )}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Row({ row, move, fmt, region, boardKey }: { row: BoardRow; move: Movement | undefined; fmt: (n: number) => string; region: RegionCode; boardKey: string }) {
  const highlight = move === "new" || (typeof move === "number" && move > 0);
  return (
    <motion.li
      layout
      layoutId={`card-${row.listingId}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ layout: spring, default: { duration: 0.3 } }}
      className="group relative isolate flex items-center gap-3 overflow-hidden rounded-2xl border border-line bg-elev p-3 transition-shadow hover:shadow-[0_6px_24px_-12px_rgba(0,0,0,0.25)] sm:gap-4 sm:p-4"
    >
      {highlight && (
        <motion.span
          key={`${row.rank}-${String(move)}`}
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-accent-soft"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 2.6, ease: "easeOut" }}
        />
      )}
      <div className="flex w-10 shrink-0 flex-col items-center gap-1 sm:w-12">
        <span className="tabular font-display text-lg font-extrabold text-muted sm:text-xl">#{row.rank}</span>
        <MoveChip move={move} />
      </div>
      <Link href={`/p/${row.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
        <ListingLogo src={row.logoUrl} name={row.title} size={44} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-semibold group-hover:underline">{row.title}</h3>
          </div>
          {row.tagline && <p className="hidden truncate text-sm text-muted sm:block">{row.tagline}</p>}
          <Meta row={row} region={region} />
        </div>
      </Link>
      <div className="flex shrink-0 items-center gap-3">
        <div className="text-right">
          <AnimatedNumber value={row.scoreUnits} format={fmt} className="tabular block font-mono text-base font-bold sm:text-lg" />
          <a
            href={`/go/${row.slug}?b=${encodeURIComponent(boardKey)}`}
            target="_blank"
            rel="sponsored noopener"
            className="inline-flex items-center gap-0.5 text-xs text-muted hover:text-fg"
          >
            Visit <ArrowUpRight className="size-3" />
          </a>
        </div>
        <button
          type="button"
          onClick={() => requestClaim(row.takeThisSpotUnits)}
          data-region={region}
          className="hidden rounded-xl border border-line px-3 py-2 text-sm font-semibold whitespace-nowrap transition hover:border-accent hover:text-accent md:inline-flex"
        >
          Take #{row.rank} · {fmt(row.takeThisSpotUnits)}
        </button>
      </div>
    </motion.li>
  );
}

function EmptyBoard({ takeFirst, region }: { takeFirst: number; region: RegionCode }) {
  return (
    <motion.div
      initial={false}
      className="flex flex-col items-center rounded-3xl border-2 border-dashed border-line px-6 py-16 text-center"
    >
      <Crown className="size-12 animate-float fill-[var(--gold-1)] text-[var(--gold-2)]" />
      <h3 className="mt-4 font-display text-2xl font-bold">Nobody&apos;s here yet</h3>
      <p className="mt-2 max-w-sm text-muted">The top spot is wide open. Claim #1 and it&apos;s yours until someone pays more.</p>
      <button
        type="button"
        onClick={() => requestClaim(takeFirst)}
        data-region={region}
        className="mt-6 rounded-xl bg-gradient-to-r from-accent to-accent-2 px-6 py-3 font-semibold text-accent-fg shadow-[0_8px_24px_-8px_var(--accent-glow)]"
      >
        Claim #1 for {money(takeFirst, region)}
      </button>
    </motion.div>
  );
}

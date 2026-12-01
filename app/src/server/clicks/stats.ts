/**
 * Click numbers shown to owners and the public (prd F-18/F-19, techspec §9).
 *
 * Totals = finished days from `clicks_daily` (filled by the nightly rollup) + raw clicks after the last
 * rolled-up day. The rollup only ever writes whole UTC days before today, so the two parts never overlap
 * and the numbers stay exact even if the cron is late. Bots are never counted.
 */
import { and, eq, gte, inArray, lte, max, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { clicks, clicksDaily } from "@/db/schema";
import type { RegionCode } from "../config/regions";

const DAY_MS = 86_400_000;

/** UTC calendar day, e.g. "2026-12-03". Click days are always UTC (both boards). */
export const utcDay = (d: Date): string => d.toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS));
export const dayStart = (day: string): Date => new Date(`${day}T00:00:00Z`);

export interface ClickCounts {
  /** Last 7 / 30 UTC days, today included. */
  d7: number;
  d30: number;
  all: number;
  /** All-time clicks by board region; clicks without a region are under "unknown". */
  byRegion: Record<string, number>;
}

const empty = (): ClickCounts => ({ d7: 0, d30: 0, all: 0, byRegion: {} });

/** Last day fully stored in clicks_daily (null = nothing rolled up yet). */
export async function lastRolledDay(db: Db): Promise<string | null> {
  const [r] = await db.select({ day: max(clicksDaily.day) }).from(clicksDaily);
  return r?.day ?? null;
}

export async function clickCounts(db: Db, ids: string[], now = new Date()): Promise<Map<string, ClickCounts>> {
  const out = new Map<string, ClickCounts>();
  if (!ids.length) return out;
  const today = utcDay(now);
  const d7From = addDays(today, -6);
  const d30From = addDays(today, -29);
  const rolled = await lastRolledDay(db);
  const rawFrom = rolled ? dayStart(addDays(rolled, 1)) : null;

  const add = (listingId: string, region: string | null, all: number, d30: number, d7: number) => {
    const c = out.get(listingId) ?? empty();
    c.all += all;
    c.d30 += d30;
    c.d7 += d7;
    const key = region ?? "unknown";
    c.byRegion[key] = (c.byRegion[key] ?? 0) + all;
    out.set(listingId, c);
  };

  const [daily, raw] = await Promise.all([
    rolled
      ? db
          .select({
            listingId: clicksDaily.listingId,
            region: clicksDaily.region,
            all: sql<number>`sum(${clicksDaily.clicks})::int`,
            d30: sql<number>`coalesce(sum(${clicksDaily.clicks}) filter (where ${clicksDaily.day} >= ${d30From}), 0)::int`,
            d7: sql<number>`coalesce(sum(${clicksDaily.clicks}) filter (where ${clicksDaily.day} >= ${d7From}), 0)::int`,
          })
          .from(clicksDaily)
          .where(and(inArray(clicksDaily.listingId, ids), lte(clicksDaily.day, rolled)))
          .groupBy(clicksDaily.listingId, clicksDaily.region)
      : Promise.resolve([]),
    db
      .select({
        listingId: clicks.listingId,
        region: clicks.region,
        all: sql<number>`count(*)::int`,
        d30: sql<number>`count(*) filter (where ${clicks.ts} >= ${dayStart(d30From).toISOString()}::timestamptz)::int`,
        d7: sql<number>`count(*) filter (where ${clicks.ts} >= ${dayStart(d7From).toISOString()}::timestamptz)::int`,
      })
      .from(clicks)
      .where(and(inArray(clicks.listingId, ids), eq(clicks.isBot, false), rawFrom ? gte(clicks.ts, rawFrom) : undefined))
      .groupBy(clicks.listingId, clicks.region),
  ]);
  for (const r of daily) add(r.listingId, r.region === "unknown" ? null : r.region, r.all, r.d30, r.d7);
  for (const r of raw) add(r.listingId, r.region, r.all, r.d30, r.d7);
  return out;
}

/** Clicks credited to a region: clicks from its boards, plus untagged clicks when it's the listing's only region. */
export function regionClicks(c: ClickCounts | undefined, region: RegionCode, onlyRegion: boolean): number {
  if (!c) return 0;
  return (c.byRegion[region] ?? 0) + (onlyRegion ? (c.byRegion.unknown ?? 0) : 0);
}

/** Cost per click in a region = money paid there ÷ its clicks (2 decimals). Null until the first click. */
export function costPerClick(totalUnits: number, c: ClickCounts | undefined, region: RegionCode, onlyRegion: boolean): number | null {
  const n = regionClicks(c, region, onlyRegion);
  return n > 0 ? Math.round((totalUnits / n) * 100) / 100 : null;
}

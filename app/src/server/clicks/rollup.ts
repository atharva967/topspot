/**
 * Nightly click rollup (techspec §9, cron `rollup-clicks` at 00:15 UTC): raw `clicks` → `clicks_daily`.
 * Rolls every finished UTC day after the last rolled-up one (catches up if a night was missed).
 * Rewriting a day is idempotent: delete + insert in one transaction. Raw clicks are kept for owner charts.
 */
import { and, eq, gte, lt, min, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { clicks, clicksDaily } from "@/db/schema";
import { addDays, dayStart, lastRolledDay, utcDay } from "./stats";

/** Safety cap per run; a later run continues where this one stopped. */
export const MAX_DAYS_PER_RUN = 400;

export async function rollupDay(db: Db, day: string): Promise<number> {
  const from = dayStart(day);
  const to = dayStart(addDays(day, 1));
  return db.transaction(async (tx) => {
    await tx.delete(clicksDaily).where(eq(clicksDaily.day, day));
    const rows = await tx
      .select({ listingId: clicks.listingId, region: sql<string>`coalesce(${clicks.region}, 'unknown')`, n: sql<number>`count(*)::int` })
      .from(clicks)
      .where(and(eq(clicks.isBot, false), gte(clicks.ts, from), lt(clicks.ts, to)))
      .groupBy(clicks.listingId, sql`coalesce(${clicks.region}, 'unknown')`);
    if (rows.length) await tx.insert(clicksDaily).values(rows.map((r) => ({ listingId: r.listingId, day, region: r.region, clicks: r.n })));
    return rows.length;
  });
}

export async function rollupClicks(db: Db, now = new Date()): Promise<{ days: number; from: string | null; to: string | null; rows: number }> {
  const yesterday = addDays(utcDay(now), -1);
  const rolled = await lastRolledDay(db);
  let from = rolled ? addDays(rolled, 1) : null;
  if (!from) {
    const [first] = await db.select({ ts: min(clicks.ts) }).from(clicks);
    if (!first?.ts) return { days: 0, from: null, to: null, rows: 0 };
    from = utcDay(first.ts);
  }
  let days = 0;
  let rows = 0;
  let day = from;
  for (; day <= yesterday && days < MAX_DAYS_PER_RUN; day = addDays(day, 1)) {
    rows += await rollupDay(db, day);
    days++;
  }
  // A day with no clicks writes no rows, so the "last rolled day" marker may stay behind it. That's still
  // exact (clickCounts reads raw clicks after the marker); quiet days are just re-checked on the next run.
  return { days, from: days ? from : null, to: days ? addDays(day, -1) : null, rows };
}

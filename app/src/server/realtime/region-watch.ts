/**
 * Cross-instance change detection for live-update streams (security audit issue 14).
 *
 * Every open /api/stream connection used to run its own "latest event id" query every 3 s, so N viewers meant
 * N queries every 3 s through a 5-connection pool. Now each server instance runs ONE check per region, shared
 * by all its open streams, and caps how many streams it holds open at once.
 */
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { events } from "@/db/schema";
import type { RegionCode } from "../config/regions";

export const DB_CHECK_MS = 3_000;
/** Most streams one server instance holds open; past this the page falls back to its slower polling. */
export const MAX_STREAMS_PER_INSTANCE = 500;

type Listener = () => void;
interface Watch {
  listeners: Set<Listener>;
  timer: ReturnType<typeof setInterval> | null;
  lastSeen: number | null;
  busy: boolean;
}

const g = globalThis as unknown as { __topspotWatches?: WeakMap<Db, Map<RegionCode, Watch>>; __topspotStreams?: { open: number } };
const watchesByDb = (g.__topspotWatches ??= new WeakMap());
const streams = (g.__topspotStreams ??= { open: 0 });

async function check(db: Db, region: RegionCode, w: Watch): Promise<void> {
  if (w.busy) return; // a slow query never piles up behind itself
  w.busy = true;
  try {
    const [row] = await db.select({ id: events.id }).from(events).where(eq(events.region, region)).orderBy(desc(events.id)).limit(1);
    const id = row?.id ?? 0;
    if (w.lastSeen === null) w.lastSeen = id;
    else if (id > w.lastSeen) {
      w.lastSeen = id;
      for (const fn of [...w.listeners]) fn();
    }
  } catch {
    /* transient DB error: the next tick retries */
  } finally {
    w.busy = false;
  }
}

/** Calls `fn` when a new event appears in the region (from any server instance). Returns unsubscribe. */
export function watchRegionEvents(db: Db, region: RegionCode, fn: Listener, intervalMs = DB_CHECK_MS): () => void {
  let byRegion = watchesByDb.get(db);
  if (!byRegion) watchesByDb.set(db, (byRegion = new Map()));
  let w = byRegion.get(region);
  if (!w) byRegion.set(region, (w = { listeners: new Set(), timer: null, lastSeen: null, busy: false }));
  const watch = w;
  watch.listeners.add(fn);
  if (!watch.timer) {
    void check(db, region, watch);
    watch.timer = setInterval(() => void check(db, region, watch), intervalMs);
  }
  return () => {
    watch.listeners.delete(fn);
    if (watch.listeners.size === 0 && watch.timer) {
      clearInterval(watch.timer);
      watch.timer = null;
      watch.lastSeen = null;
    }
  };
}

/** For tests: is a shared check running for this region? */
export function isWatching(db: Db, region: RegionCode): boolean {
  return !!watchesByDb.get(db)?.get(region)?.timer;
}

/** Reserve one of this instance's stream slots; false when full. Pair every true with releaseStreamSlot(). */
export function reserveStreamSlot(max = MAX_STREAMS_PER_INSTANCE): boolean {
  if (streams.open >= max) return false;
  streams.open++;
  return true;
}

export function releaseStreamSlot(): void {
  streams.open = Math.max(0, streams.open - 1);
}

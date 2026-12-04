/**
 * Public abuse limits (security audit issues 9, 10, 13, 14, 15).
 *
 * Fixed-window counters stored in Postgres, so every server instance shares them and no extra service is needed.
 * One atomic INSERT … ON CONFLICT DO UPDATE per hit: parallel requests can't slip past the count the way a
 * "count rows, then insert" check can. Subjects (IP hashes, emails) are hashed again before they become keys.
 * An Upstash Redis store can replace `hit` later without changing callers.
 */
import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { rateLimits } from "@/db/schema";

export interface LimitRule {
  max: number;
  windowMs: number;
}

const MIN = 60_000;

export const LIMITS = {
  /** Claim starts (each can create a Dodo checkout, a Safe Browsing lookup and page fetches). */
  claimPerIp: { max: 10, windowMs: 10 * MIN },
  claimPerEmail: { max: 10, windowMs: 60 * MIN },
  /** Claim-box lookups while typing (debounced 500 ms in the UI). */
  resolvePerIp: { max: 60, windowMs: MIN },
  /** Lookups that fetch an outside web page (cache misses). Over the limit we show the plain name, no fetch. */
  resolveFetchPerIp: { max: 20, windowMs: 10 * MIN },
  /** Login-link emails. Per mailbox ("a+1@x.com" and "a+2@x.com" are one mailbox) and per caller. */
  loginPerMailbox: { max: 5, windowMs: 15 * MIN },
  loginPerIp: { max: 10, windowMs: 15 * MIN },
  /** Listing reports: per caller, and a site-wide ceiling so a flood can't bury the admin queue. */
  reportPerIp: { max: 5, windowMs: 60 * MIN },
  reportGlobal: { max: 300, windowMs: 60 * MIN },
  /** Live-update stream opens (the browser reconnects about once a minute per open tab). */
  streamPerIp: { max: 30, windowMs: 5 * MIN },
} as const satisfies Record<string, LimitRule>;

export type LimitName = keyof typeof LIMITS;

export interface LimitResult {
  ok: boolean;
  count: number;
  /** Seconds until this window ends. */
  retryAfterSec: number;
}

const keyHash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

/** Counts one hit for `subject` under limit `name`; ok=false once the window's count passes the limit. */
export async function hit(db: Db, name: LimitName, subject: string | null | undefined, now = new Date()): Promise<LimitResult> {
  const rule: LimitRule = LIMITS[name];
  const window = Math.floor(now.getTime() / rule.windowMs);
  const windowEnd = (window + 1) * rule.windowMs;
  const key = `${name}:${keyHash(subject || "unknown")}:${window}`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, expiresAt: new Date(windowEnd) })
    .onConflictDoUpdate({ target: rateLimits.key, set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  const count = row?.count ?? 1;
  return { ok: count <= rule.max, count, retryAfterSec: Math.max(1, Math.ceil((windowEnd - now.getTime()) / 1000)) };
}

/** Checks several limits in order and stops at the first one that is over (later ones aren't counted). */
export async function hitAll(db: Db, checks: [LimitName, string | null | undefined][], now = new Date()): Promise<LimitResult & { name?: LimitName }> {
  let last: LimitResult = { ok: true, count: 0, retryAfterSec: 0 };
  for (const [name, subject] of checks) {
    last = await hit(db, name, subject, now);
    if (!last.ok) return { ...last, name };
  }
  return last;
}

/** Daily cleanup of finished windows. */
export async function pruneRateLimits(db: Db, now = new Date()): Promise<number> {
  const gone = await db.delete(rateLimits).where(lt(rateLimits.expiresAt, now)).returning({ key: rateLimits.key });
  return gone.length;
}

/**
 * "alice+promo@Example.com" → "alice@example.com": plus-address variants land in one inbox,
 * so they share one login-link budget.
 */
export function mailboxKey(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at <= 0) return e;
  return `${e.slice(0, at).split("+")[0]}${e.slice(at)}`;
}

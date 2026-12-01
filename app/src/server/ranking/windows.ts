import type { CitySlug, RegionCode, RegionRules } from "../config/regions";

/**
 * Time windows + board keys. Source: techspec.md §4 "Board keys", §5.1.
 *
 * A "day" is the calendar day in the REGION's timezone:
 *   Global → UTC midnight, India → IST (Asia/Kolkata) midnight.
 * Windows are half-open: [start, end).
 */

export type LocalDate = `${number}-${number}-${number}`; // YYYY-MM-DD

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Calendar date (YYYY-MM-DD) of `instant` in `timeZone`. */
export function localDate(instant: Date, timeZone: string): LocalDate {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant) as LocalDate;
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (IST → +330). */
export function tzOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

function parseLocalDate(date: string): { y: number; m: number; d: number } {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`invalid local date: ${date}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new Error(`invalid local date: ${date}`);
  }
  return { y, m: mo, d };
}

/** The UTC instant at which local midnight of `date` happens in `timeZone`. */
export function zonedMidnight(date: string, timeZone: string): Date {
  const { y, m, d } = parseLocalDate(date);
  const guess = Date.UTC(y, m - 1, d);
  let ts = guess - tzOffsetMinutes(new Date(guess), timeZone) * 60_000;
  // second pass handles DST transitions (not needed for UTC/IST, kept for future regions)
  ts = guess - tzOffsetMinutes(new Date(ts), timeZone) * 60_000;
  return new Date(ts);
}

export function addDays(date: string, days: number): LocalDate {
  const { y, m, d } = parseLocalDate(date);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10) as LocalDate;
}

export interface TimeWindow {
  start: Date; // inclusive
  end: Date; // exclusive
}

/** [local midnight of `date`, next local midnight) in the region's timezone. */
export function dayWindow(date: string, region: Pick<RegionRules, "timezone">): TimeWindow {
  return {
    start: zonedMidnight(date, region.timezone),
    end: zonedMidnight(addDays(date, 1), region.timezone),
  };
}

/** Today's window for the region at `now`. */
export function todayWindow(region: Pick<RegionRules, "timezone">, now = new Date()): TimeWindow & { date: LocalDate } {
  const date = localDate(now, region.timezone);
  return { date, ...dayWindow(date, region) };
}

/** Milliseconds until the region's Today board resets. */
export function msUntilReset(region: Pick<RegionRules, "timezone">, now = new Date()): number {
  return todayWindow(region, now).end.getTime() - now.getTime();
}

/** ISO-8601 week key, e.g. "2026-W51" (weeks start Monday). Used by the weekly board (P1). */
export function isoWeekKey(date: string): string {
  const { y, m, d } = parseLocalDate(date);
  const t = new Date(Date.UTC(y, m - 1, d));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Board keys
// ---------------------------------------------------------------------------

export type BoardScope =
  | { type: "region" }
  | { type: "category"; slug: string }
  | { type: "city"; slug: CitySlug };

export type BoardWindow = { type: "all" } | { type: "day"; date: LocalDate };

export interface BoardRef {
  region: RegionCode;
  scope: BoardScope;
  window: BoardWindow;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * in:all · in:today:2026-12-15 · in:cat:saas:all · in:city:bengaluru:today:2026-12-15
 * ("today" in the key always carries its date, so archived days keep the same key.)
 */
export function boardKey(ref: BoardRef): string {
  const parts: string[] = [ref.region];
  if (ref.scope.type === "category") parts.push("cat", ref.scope.slug);
  if (ref.scope.type === "city") parts.push("city", ref.scope.slug);
  if (ref.window.type === "all") parts.push("all");
  else parts.push("today", ref.window.date);
  return parts.join(":");
}

export function parseBoardKey(key: string): BoardRef | null {
  const parts = key.split(":");
  const region = parts.shift();
  if (region !== "global" && region !== "in") return null;

  let scope: BoardScope = { type: "region" };
  if (parts[0] === "cat" || parts[0] === "city") {
    const kind = parts.shift();
    const slug = parts.shift();
    if (!slug || !SLUG_RE.test(slug)) return null;
    if (kind === "city") {
      if (region !== "in") return null;
      scope = { type: "city", slug: slug as CitySlug };
    } else {
      scope = { type: "category", slug };
    }
  }

  let window: BoardWindow;
  if (parts.length === 1 && parts[0] === "all") window = { type: "all" };
  else if (parts.length === 2 && parts[0] === "today" && DATE_RE.test(parts[1])) {
    try {
      parseLocalDate(parts[1]);
    } catch {
      return null;
    }
    window = { type: "day", date: parts[1] as LocalDate };
  } else return null;

  return { region, scope, window };
}

/**
 * Every board a payment counts towards (techspec §7.3 "affected board keys"):
 * region all-time + today, category all-time + today, city all-time + today (India).
 */
export function affectedBoardKeys(args: {
  region: RegionCode;
  timezone: string;
  categorySlug: string | null;
  city: CitySlug | null;
  at: Date;
}): string[] {
  const date = localDate(args.at, args.timezone);
  const scopes: BoardScope[] = [{ type: "region" }];
  if (args.categorySlug) scopes.push({ type: "category", slug: args.categorySlug });
  if (args.city && args.region === "in") scopes.push({ type: "city", slug: args.city });
  return scopes.flatMap((scope) => [
    boardKey({ region: args.region, scope, window: { type: "all" } }),
    boardKey({ region: args.region, scope, window: { type: "day", date } }),
  ]);
}

/**
 * Ordering of a board. Source: techspec.md §5.1–5.2.
 *   score DESC, reachedAt ASC (whoever reached that total first ranks higher), listingId ASC (stable).
 * Amounts here are minor units (cents / paise).
 */

export interface Standing {
  listingId: string;
  totalMinor: number;
  /** When the listing reached its current total on this board. */
  reachedAt: Date;
}

export interface RankedStanding extends Standing {
  rank: number;
}

export function compareStandings(a: Standing, b: Standing): number {
  if (a.totalMinor !== b.totalMinor) return b.totalMinor - a.totalMinor;
  const t = a.reachedAt.getTime() - b.reachedAt.getTime();
  if (t !== 0) return t;
  return a.listingId < b.listingId ? -1 : a.listingId > b.listingId ? 1 : 0;
}

/** Sorts and assigns 1-based ranks. Listings with a zero total are not ranked. */
export function rankStandings(standings: readonly Standing[]): RankedStanding[] {
  return standings
    .filter((s) => s.totalMinor > 0)
    .slice()
    .sort(compareStandings)
    .map((s, i) => ({ ...s, rank: i + 1 }));
}

/**
 * The rank `listingId` would have if its total became `newTotalMinor` at `at`.
 * Everyone else keeps their current standing. A listing that ties with us but
 * reached that total earlier stays ahead (it was first).
 */
export function rankForTotal(
  standings: readonly Standing[],
  args: { listingId?: string | null; newTotalMinor: number; at: Date },
): number {
  let ahead = 0;
  for (const s of standings) {
    if (s.listingId === args.listingId || s.totalMinor <= 0) continue;
    if (s.totalMinor > args.newTotalMinor) ahead++;
    else if (s.totalMinor === args.newTotalMinor && s.reachedAt.getTime() <= args.at.getTime()) ahead++;
  }
  return ahead + 1;
}

/**
 * Redis ZSET score that preserves the ordering inside one double:
 *   units + (1 − minutesSinceEpoch2026 / 1e8)
 * Higher units win; for equal units the EARLIER reachedAt gets the larger fraction.
 * units ≤ 1e7 with 1e-8 resolution = 1e15 distinct values < 2^53, so it is exact.
 * (1e8 minutes ≈ 190 years.) Same-amount ties inside the same minute fall back to
 * Redis member order; Postgres stays the source of truth.
 */
const EPOCH_2026_MIN = Date.UTC(2026, 0, 1) / 60_000;

export function zsetScore(totalUnits: number, reachedAt: Date): number {
  const mins = Math.max(0, Math.floor(reachedAt.getTime() / 60_000) - EPOCH_2026_MIN);
  return totalUnits + (1 - mins / 1e8);
}

/** Inverse of the integer part of zsetScore (for reading cached boards). */
export function unitsFromZsetScore(score: number): number {
  return Math.floor(score - 1e-12);
}

/** Who changed rank between two snapshots of the same board (used for outbid alerts). */
export interface RankChange {
  listingId: string;
  before: number | null;
  after: number | null;
}

export function diffRanks(before: readonly RankedStanding[], after: readonly RankedStanding[]): RankChange[] {
  const b = new Map(before.map((s) => [s.listingId, s.rank]));
  const a = new Map(after.map((s) => [s.listingId, s.rank]));
  const ids = new Set([...b.keys(), ...a.keys()]);
  const out: RankChange[] = [];
  for (const id of ids) {
    const rb = b.get(id) ?? null;
    const ra = a.get(id) ?? null;
    if (rb !== ra) out.push({ listingId: id, before: rb, after: ra });
  }
  return out.sort((x, y) => (x.after ?? Infinity) - (y.after ?? Infinity));
}

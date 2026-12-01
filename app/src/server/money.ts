import type { RegionRules } from "./config/regions";

/**
 * Money helpers. Amounts are integers:
 *  - "units"  = whole dollars / rupees (what users type)
 *  - "minor"  = cents / paise (what we store and send to the payment provider)
 * Never use floats for money.
 */

export class MoneyError extends Error {}

export function assertSafeInt(n: number, label = "amount"): number {
  if (!Number.isSafeInteger(n)) throw new MoneyError(`${label} must be a safe integer, got ${n}`);
  return n;
}

export function unitsToMinor(units: number, region: Pick<RegionRules, "minorPerUnit">): number {
  assertSafeInt(units, "units");
  return assertSafeInt(units * region.minorPerUnit, "minor");
}

/** Converts minor → whole units. Throws if the amount is not a whole unit (bids are always whole). */
export function minorToUnits(minor: number, region: Pick<RegionRules, "minorPerUnit">): number {
  assertSafeInt(minor, "minor");
  if (minor % region.minorPerUnit !== 0) {
    throw new MoneyError(`minor amount ${minor} is not a whole unit`);
  }
  return minor / region.minorPerUnit;
}

/**
 * Formats whole units for display: `$1,250` / `₹1,25,000` (Indian digit grouping).
 * `compact` → `$1.3K` / `₹1.3L`.
 */
export function formatUnits(
  units: number,
  region: Pick<RegionRules, "currency" | "locale">,
  opts: { compact?: boolean } = {},
): string {
  if (opts.compact && region.currency === "INR" && Math.abs(units) >= 100_000) {
    return formatInrCompact(units);
  }
  return new Intl.NumberFormat(region.locale, {
    style: "currency",
    currency: region.currency,
    maximumFractionDigits: opts.compact ? 1 : 0,
    minimumFractionDigits: 0,
    notation: opts.compact ? "compact" : "standard",
  }).format(units);
}

export function formatMinor(
  minor: number,
  region: Pick<RegionRules, "currency" | "locale" | "minorPerUnit">,
  opts: { compact?: boolean } = {},
): string {
  return formatUnits(Math.floor(minor / region.minorPerUnit), region, opts);
}

/** Cost per click and other small amounts: always 2 decimals ("₹2.35", "$0.40"). */
export function formatPrecise(amount: number, region: Pick<RegionRules, "currency" | "locale">): string {
  return new Intl.NumberFormat(region.locale, { style: "currency", currency: region.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

/** ₹1.2L (lakh) / ₹3.4Cr (crore) — how Indian users read big numbers. */
function formatInrCompact(units: number): string {
  const sign = units < 0 ? "-" : "";
  const abs = Math.abs(units);
  const fmt = (n: number) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, "");
  if (abs >= 10_000_000) return `${sign}₹${fmt(abs / 10_000_000)}Cr`;
  return `${sign}₹${fmt(abs / 100_000)}L`;
}

import type { RegionRules } from "../config/regions";

/**
 * Pricing rules — pure functions, no I/O. Source: prd.md F-07, techspec.md §5.3.
 * Everything here is in WHOLE units (dollars / rupees).
 */

type Rules = Pick<
  RegionRules,
  "minBidUnits" | "raiseStepUnits" | "takeFirstAbsUnits" | "takeFirstPct" | "maxBidUnits"
>;

/**
 * Smallest total that takes #1:
 *   max(top + takeFirstAbs, ceil(top × (1 + takeFirstPct))), never below the minimum bid.
 * Empty board → the minimum bid.
 */
export function minToTakeFirst(rules: Rules, currentTopUnits: number | null): number {
  if (currentTopUnits === null || currentTopUnits <= 0) return rules.minBidUnits;
  const byAbs = currentTopUnits + rules.takeFirstAbsUnits;
  const byPct = Math.ceil(currentTopUnits * (1 + rules.takeFirstPct) - 1e-9);
  return Math.max(byAbs, byPct, rules.minBidUnits);
}

/** Smallest total that passes a listing currently at `aboveUnits` (strictly greater; ties go to whoever was first). */
export function minToOvertake(rules: Rules, aboveUnits: number, currentUnits = 0): number {
  const target = aboveUnits + 1;
  const floor = currentUnits > 0 ? currentUnits + rules.raiseStepUnits : rules.minBidUnits;
  return Math.max(target, floor);
}

export type BidErrorCode = "NOT_INTEGER" | "BELOW_MIN" | "ABOVE_MAX" | "RAISE_TOO_SMALL";

export type BidCheck =
  | { ok: true; kind: "new" | "raise"; chargeUnits: number; newTotalUnits: number }
  | { ok: false; code: BidErrorCode; minTotalUnits?: number; maxTotalUnits?: number };

/**
 * Validates the TOTAL a listing wants to reach in a region.
 *  - new listing (current total 0): total ≥ minBid, charge = total
 *  - raise: total − current ≥ raiseStep, charge = difference
 *  - total ≤ maxBid always
 */
export function checkBid(rules: Rules, currentTotalUnits: number, newTotalUnits: number): BidCheck {
  if (!Number.isSafeInteger(newTotalUnits) || !Number.isSafeInteger(currentTotalUnits) || currentTotalUnits < 0) {
    return { ok: false, code: "NOT_INTEGER" };
  }
  if (newTotalUnits > rules.maxBidUnits) {
    return { ok: false, code: "ABOVE_MAX", maxTotalUnits: rules.maxBidUnits };
  }
  if (currentTotalUnits === 0) {
    if (newTotalUnits < rules.minBidUnits) {
      return { ok: false, code: "BELOW_MIN", minTotalUnits: rules.minBidUnits };
    }
    return { ok: true, kind: "new", chargeUnits: newTotalUnits, newTotalUnits };
  }
  const minTotal = currentTotalUnits + rules.raiseStepUnits;
  if (newTotalUnits < minTotal) {
    return { ok: false, code: "RAISE_TOO_SMALL", minTotalUnits: minTotal };
  }
  return { ok: true, kind: "raise", chargeUnits: newTotalUnits - currentTotalUnits, newTotalUnits };
}

/** Human message for a failed check (UI + server action errors). */
export function bidErrorMessage(check: Extract<BidCheck, { ok: false }>, format: (units: number) => string): string {
  switch (check.code) {
    case "NOT_INTEGER":
      return "Amount must be a whole number.";
    case "BELOW_MIN":
      return `The minimum for a new listing is ${format(check.minTotalUnits!)}.`;
    case "ABOVE_MAX":
      return `The maximum is ${format(check.maxTotalUnits!)}.`;
    case "RAISE_TOO_SMALL":
      return `To raise, your new total must be at least ${format(check.minTotalUnits!)}.`;
  }
}

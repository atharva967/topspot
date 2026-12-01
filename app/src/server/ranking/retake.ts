/**
 * "How much do I need to get back to rank N on this board?" — used by outbid alerts and the
 * retake claim page. Answer is the listing's NEW ALL-TIME TOTAL in the region (what the claim
 * box takes), so day/category/city boards are converted via the listing's current board score.
 */
import type { RegionRules } from "../config/regions";
import { minToTakeFirst } from "./rules";
import type { Standing } from "./standings";

export function totalNeededForRank(args: {
  rules: Pick<RegionRules, "minBidUnits" | "raiseStepUnits" | "takeFirstAbsUnits" | "takeFirstPct" | "maxBidUnits" | "minorPerUnit">;
  /** Current standings of the board (any order). */
  standings: readonly Standing[];
  listingId: string;
  targetRank: number;
  /** Listing's current all-time total in the region, whole units. */
  currentTotalUnits: number;
}): number {
  const { rules, standings, listingId, currentTotalUnits } = args;
  const unit = rules.minorPerUnit;
  const others = standings.filter((s) => s.listingId !== listingId && s.totalMinor > 0).sort((a, b) => b.totalMinor - a.totalMinor);
  const mine = standings.find((s) => s.listingId === listingId);
  const boardScoreUnits = mine ? Math.floor(mine.totalMinor / unit) : 0;
  const targetRank = Math.max(1, Math.floor(args.targetRank));

  let neededBoardScore: number;
  if (others.length < targetRank) {
    neededBoardScore = boardScoreUnits; // the rank is free — any valid raise keeps/gets it
  } else if (targetRank === 1) {
    neededBoardScore = minToTakeFirst(rules, Math.floor(others[0].totalMinor / unit));
  } else {
    // pass whoever would sit at targetRank (ties go to the earlier payer, so strictly more)
    neededBoardScore = Math.floor(others[targetRank - 1].totalMinor / unit) + 1;
  }
  const total = currentTotalUnits + Math.max(0, neededBoardScore - boardScoreUnits);
  const floor = currentTotalUnits > 0 ? currentTotalUnits + rules.raiseStepUnits : rules.minBidUnits;
  return Math.min(rules.maxBidUnits, Math.max(total, floor));
}

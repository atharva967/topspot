/**
 * "What rank does this amount buy me?" — techspec.md §5.4, prd F-12.
 * The user picks the listing's NEW ALL-TIME TOTAL in the region; the charge is the difference.
 * Every affected board gets that charge added to the listing's current score on that board.
 */
import type { Db } from "@/db/client";
import type { CitySlug, RegionCode } from "../config/regions";
import { minorToUnits, unitsToMinor } from "../money";
import { getStandingsByKey } from "./board-query";
import { checkBid, minToTakeFirst, type BidCheck } from "./rules";
import { rankForTotal } from "./standings";
import { affectedBoardKeys, parseBoardKey } from "./windows";
import { getRegionRules } from "../config/region-rules";

export interface BoardPreview {
  boardKey: string;
  window: "all" | "today";
  scope: "region" | "category" | "city";
  currentRank: number | null;
  currentScoreUnits: number;
  /** Rank after paying (null when the bid is invalid). */
  rankAfter: number | null;
  topUnits: number | null;
  /** New all-time total needed to be #1 on this board. */
  totalToTakeFirstUnits: number;
}

export interface ClaimPreview {
  region: RegionCode;
  currentTotalUnits: number;
  check: BidCheck;
  boards: BoardPreview[];
}

export async function previewClaim(
  db: Db,
  args: {
    tenantId: string;
    region: RegionCode;
    listingId: string | null;
    currentTotalMinor: number;
    newTotalUnits: number;
    categorySlug: string | null;
    city: CitySlug | null;
    now?: Date;
  },
): Promise<ClaimPreview> {
  const region = await getRegionRules(db, args.region);
  const now = args.now ?? new Date();
  const currentTotalUnits = minorToUnits(args.currentTotalMinor, region);
  const check = checkBid(region, currentTotalUnits, args.newTotalUnits);
  const chargeMinor = check.ok ? unitsToMinor(check.chargeUnits, region) : 0;

  const keys = affectedBoardKeys({ region: args.region, timezone: region.timezone, categorySlug: args.categorySlug, city: args.city, at: now });
  const boards = await Promise.all(
    keys.map(async (boardKey): Promise<BoardPreview> => {
      const ref = parseBoardKey(boardKey)!;
      const standings = await getStandingsByKey(db, args.tenantId, boardKey);
      const mine = args.listingId ? standings.find((s) => s.listingId === args.listingId) : undefined;
      const others = standings.filter((s) => s.listingId !== args.listingId);
      const top = others[0];
      const topUnits = top ? Math.floor(top.totalMinor / region.minorPerUnit) : null;
      const currentScoreMinor = mine?.totalMinor ?? 0;
      // all-time score == total; a day board only counts today's part of it
      const nonBoardPartUnits = currentTotalUnits - Math.floor(currentScoreMinor / region.minorPerUnit);
      return {
        boardKey,
        window: ref.window.type === "all" ? "all" : "today",
        scope: ref.scope.type,
        currentRank: mine?.rank ?? null,
        currentScoreUnits: Math.floor(currentScoreMinor / region.minorPerUnit),
        rankAfter: check.ok ? rankForTotal(standings, { listingId: args.listingId, newTotalMinor: currentScoreMinor + chargeMinor, at: now }) : null,
        topUnits,
        totalToTakeFirstUnits: Math.max(
          minToTakeFirst(region, topUnits) + nonBoardPartUnits,
          currentTotalUnits > 0 ? currentTotalUnits + region.raiseStepUnits : region.minBidUnits,
        ),
      };
    }),
  );
  return { region: args.region, currentTotalUnits, check, boards };
}

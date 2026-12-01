/** Everything the /claim?t= retake page needs, priced LIVE (never trusts the email's price). */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listingRegionTotals, listings } from "@/db/schema";
import type { RegionCode } from "../config/regions";
import { getStandingsByKey } from "../ranking/board-query";
import { totalNeededForRank } from "../ranking/retake";
import { parseBoardKey } from "../ranking/windows";
import { verifyLink } from "./tokens";
import { getRegionRules } from "../config/region-rules";

export type RetakeView =
  | { ok: false; reason: "invalid" | "expired" | "gone" }
  | {
      ok: true;
      region: RegionCode;
      listing: { id: string; slug: string; title: string; url: string; logoUrl: string | null };
      boardKey: string;
      targetRank: number;
      currentRank: number | null;
      currentTotalUnits: number;
      neededTotalUnits: number;
      alreadyThere: boolean;
      rival: { title: string; slug: string } | null;
    };

export async function getRetakeView(db: Db, token: string, secret: string, now = Date.now()): Promise<RetakeView> {
  const v = verifyLink(token, "retake", secret, now);
  if (!v.ok) return { ok: false, reason: v.reason === "expired" ? "expired" : "invalid" };
  const { l: listingId, b: boardKey, r: targetRank } = v.payload;
  const ref = parseBoardKey(boardKey);
  if (!ref) return { ok: false, reason: "invalid" };

  const [l] = await db.select().from(listings).where(eq(listings.id, listingId));
  if (!l || l.status !== "live") return { ok: false, reason: "gone" };
  const rules = await getRegionRules(db, ref.region);

  const standings = await getStandingsByKey(db, l.tenantId, boardKey);
  const [t] = await db
    .select({ total: listingRegionTotals.totalMinor })
    .from(listingRegionTotals)
    .where(and(eq(listingRegionTotals.listingId, l.id), eq(listingRegionTotals.region, ref.region)));
  const currentTotalUnits = Math.floor((t?.total ?? 0) / rules.minorPerUnit);
  const currentRank = standings.find((s) => s.listingId === l.id)?.rank ?? null;
  const neededTotalUnits = totalNeededForRank({ rules, standings, listingId: l.id, targetRank, currentTotalUnits });

  // Who holds the target rank now (excluding us)
  const holder = standings.filter((s) => s.listingId !== l.id)[targetRank - 1];
  let rival: { title: string; slug: string } | null = null;
  if (holder) {
    const [r] = await db.select({ title: listings.title, slug: listings.slug }).from(listings).where(eq(listings.id, holder.listingId));
    rival = r ?? null;
  }
  return {
    ok: true,
    region: ref.region,
    listing: { id: l.id, slug: l.slug, title: l.title, url: l.url, logoUrl: l.logoUrl },
    boardKey,
    targetRank,
    currentRank,
    currentTotalUnits,
    neededTotalUnits,
    alreadyThere: currentRank !== null && currentRank <= targetRank,
    rival,
  };
}

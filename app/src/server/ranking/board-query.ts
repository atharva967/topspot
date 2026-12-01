/**
 * Reads board standings from Postgres (the source of truth). techspec.md §5.1
 *   all-time board → listing_region_totals
 *   day board      → SUM(succeeded payments in the region's local-day window)
 * Only `live` listings are ranked. The Redis cache (step 4) is built from these queries.
 */
import { and, desc, eq, gte, lt, max, sql, sum, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { categories, listingRegionTotals, listings, payments } from "@/db/schema";
import { REGIONS } from "../config/regions";
import { rankStandings, type RankedStanding } from "./standings";
import { dayWindow, parseBoardKey, type BoardRef } from "./windows";

function scopeFilter(ref: BoardRef): SQL | undefined {
  if (ref.scope.type === "category") {
    return sql`${listings.categoryId} = (select ${categories.id} from ${categories} where ${categories.slug} = ${ref.scope.slug} and ${categories.tenantId} = ${listings.tenantId})`;
  }
  if (ref.scope.type === "city") return eq(listings.city, ref.scope.slug);
  return undefined;
}

export async function getStandings(db: Db, tenantId: string, ref: BoardRef): Promise<RankedStanding[]> {
  const scope = scopeFilter(ref);

  if (ref.window.type === "all") {
    const rows = await db
      .select({ listingId: listingRegionTotals.listingId, totalMinor: listingRegionTotals.totalMinor, reachedAt: listingRegionTotals.reachedAt })
      .from(listingRegionTotals)
      .innerJoin(listings, eq(listings.id, listingRegionTotals.listingId))
      .where(
        and(
          eq(listings.tenantId, tenantId),
          eq(listings.status, "live"),
          eq(listingRegionTotals.region, ref.region),
          sql`${listingRegionTotals.totalMinor} > 0`,
          scope,
        ),
      )
      .orderBy(desc(listingRegionTotals.totalMinor), listingRegionTotals.reachedAt);
    return rankStandings(rows);
  }

  const w = dayWindow(ref.window.date, REGIONS[ref.region]);
  const rows = await db
    .select({
      listingId: payments.listingId,
      totalMinor: sum(payments.amountMinor).mapWith(Number),
      reachedAt: max(payments.succeededAt),
    })
    .from(payments)
    .innerJoin(listings, eq(listings.id, payments.listingId))
    .where(
      and(
        eq(listings.tenantId, tenantId),
        eq(listings.status, "live"),
        eq(payments.region, ref.region),
        eq(payments.status, "succeeded"),
        gte(payments.succeededAt, w.start),
        lt(payments.succeededAt, w.end),
        scope,
      ),
    )
    .groupBy(payments.listingId);
  return rankStandings(rows.map((r) => ({ listingId: r.listingId, totalMinor: r.totalMinor, reachedAt: r.reachedAt ?? w.start })));
}

export async function getStandingsByKey(db: Db, tenantId: string, key: string): Promise<RankedStanding[]> {
  const ref = parseBoardKey(key);
  if (!ref) throw new Error(`invalid board key ${key}`);
  return getStandings(db, tenantId, ref);
}

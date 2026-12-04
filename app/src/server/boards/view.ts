/**
 * Read models for the board UI (appflow.md §3.1). Everything a board screen needs in one call.
 * Amounts leave this module as WHOLE units (dollars / rupees) — the UI never sees minor units.
 */
import { and, desc, eq, gt, gte, inArray, lt, or, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { categories, events, listingRegionTotals, listings, payments } from "@/db/schema";
import { REGIONS, type RegionCode } from "../config/regions";
import { clickCounts, costPerClick, regionClicks } from "../clicks/stats";
import { getStandings } from "../ranking/board-query";
import { minToOvertake, minToTakeFirst } from "../ranking/rules";
import { boardKey, dayWindow, localDate, type BoardRef } from "../ranking/windows";
import { getRegionRules } from "../config/region-rules";

export interface BoardRow {
  rank: number;
  listingId: string;
  slug: string;
  title: string;
  tagline: string | null;
  logoUrl: string | null;
  url: string;
  kind: string;
  category: { slug: string; name: string; emoji: string } | null;
  city: string | null;
  scoreUnits: number;
  /** What a NEW listing would pay to take this exact rank (passes this row). */
  takeThisSpotUnits: number;
  timesRaised: number;
  timesTookFirst: number;
  /** Rank 1 only: when it last took #1 on this board. */
  heldFirstSince: string | null;
  reachedAt: string;
  /** Real (non-bot) clicks credited to this region, all-time. */
  clicks: number;
  /** Total paid in this region ÷ clicks. Null until the first click. */
  cpcUnits: number | null;
}

export interface BoardStats {
  raisedUnits: number;
  raisedTodayUnits: number;
  listings: number;
  topUnits: number | null;
  takeFirstUnits: number;
}

export interface BoardView {
  key: string;
  region: RegionCode;
  rows: BoardRow[];
  total: number;
  stats: BoardStats;
  generatedAt: string;
}

const toUnits = (minor: number, region: RegionCode) => Math.floor(minor / REGIONS[region].minorPerUnit);

export async function getBoardView(
  db: Db,
  tenantId: string,
  ref: BoardRef,
  opts: { offset?: number; limit?: number; now?: Date } = {},
): Promise<BoardView> {
  const { offset = 0, limit = 50 } = opts;
  const key = boardKey(ref);
  // Round 1: rules + standings. Round 2 (below): everything else in parallel — each DB round trip
  // costs ~10–30 ms on a hosted database, so independent queries never wait for each other.
  const [region, standings] = await Promise.all([getRegionRules(db, ref.region), getStandings(db, tenantId, ref)]);
  const page = standings.slice(offset, offset + limit);
  const ids = page.map((s) => s.listingId);

  const detailsQuery = ids.length
    ? db
        .select({
          id: listings.id,
          slug: listings.slug,
          title: listings.title,
          tagline: listings.tagline,
          logoUrl: listings.logoUrl,
          url: listings.url,
          kind: listings.kind,
          city: listings.city,
          catSlug: categories.slug,
          catName: categories.name,
          catEmoji: categories.emoji,
          timesRaised: listingRegionTotals.timesRaised,
          timesTookFirst: listingRegionTotals.firstPlaceCount,
          regionTotalMinor: listingRegionTotals.totalMinor,
        })
        .from(listings)
        .leftJoin(categories, eq(categories.id, listings.categoryId))
        .leftJoin(listingRegionTotals, and(eq(listingRegionTotals.listingId, listings.id), eq(listingRegionTotals.region, ref.region)))
        .where(inArray(listings.id, ids))
    : Promise.resolve([]);
  const firstEventQuery =
    offset === 0 && page[0]
      ? db
          .select({ at: events.createdAt })
          .from(events)
          .where(and(eq(events.type, "took_first"), eq(events.boardKey, key), eq(events.listingId, page[0].listingId)))
          .orderBy(desc(events.createdAt))
          .limit(1)
      : Promise.resolve([]);
  const [details, counts, regionsPerListing, firstEvent, money] = await Promise.all([
    detailsQuery,
    clickCounts(db, ids, opts.now),
    ids.length
      ? db
          .select({ id: listingRegionTotals.listingId, n: sql<number>`count(*)::int` })
          .from(listingRegionTotals)
          .where(and(inArray(listingRegionTotals.listingId, ids), gt(listingRegionTotals.totalMinor, 0)))
          .groupBy(listingRegionTotals.listingId)
      : Promise.resolve([]),
    firstEventQuery,
    getRegionMoney(db, tenantId, ref.region, opts.now),
  ]);
  const byId = new Map(details.map((d) => [d.id, d]));
  const onlyRegion = new Set(regionsPerListing.filter((r) => r.n === 1).map((r) => r.id));
  const heldFirstSince = offset === 0 && page[0] ? (firstEvent[0]?.at.toISOString() ?? page[0].reachedAt.toISOString()) : null;

  const rows: BoardRow[] = page.flatMap((s, i) => {
    const d = byId.get(s.listingId);
    if (!d) return [];
    const scoreUnits = toUnits(s.totalMinor, ref.region);
    const rank = s.rank;
    return [
      {
        rank,
        listingId: s.listingId,
        slug: d.slug,
        title: d.title,
        tagline: d.tagline,
        logoUrl: d.logoUrl,
        url: d.url,
        kind: d.kind,
        category: d.catSlug ? { slug: d.catSlug, name: d.catName!, emoji: d.catEmoji ?? "" } : null,
        city: d.city,
        scoreUnits,
        takeThisSpotUnits: rank === 1 ? minToTakeFirst(region, scoreUnits) : minToOvertake(region, scoreUnits),
        timesRaised: d.timesRaised ?? 0,
        timesTookFirst: d.timesTookFirst ?? 0,
        heldFirstSince: i === 0 && offset === 0 ? heldFirstSince : null,
        reachedAt: s.reachedAt.toISOString(),
        clicks: regionClicks(counts.get(s.listingId), ref.region, onlyRegion.has(s.listingId)),
        cpcUnits: costPerClick(toUnits(d.regionTotalMinor ?? 0, ref.region), counts.get(s.listingId), ref.region, onlyRegion.has(s.listingId)),
      },
    ];
  });

  const topUnits = standings[0] ? toUnits(standings[0].totalMinor, ref.region) : null;
  return {
    key,
    region: ref.region,
    rows,
    total: standings.length,
    stats: {
      ...money,
      listings: standings.length,
      topUnits,
      takeFirstUnits: minToTakeFirst(region, topUnits),
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getRegionMoney(db: Db, tenantId: string, region: RegionCode, now = new Date()) {
  const w = dayWindow(localDate(now, REGIONS[region].timezone), REGIONS[region]);
  const [row] = await db
    .select({
      all: sum(payments.amountMinor).mapWith(Number),
      today: sql<number>`coalesce(sum(${payments.amountMinor}) filter (where ${payments.succeededAt} >= ${w.start.toISOString()}::timestamptz and ${payments.succeededAt} < ${w.end.toISOString()}::timestamptz), 0)`.mapWith(
        Number,
      ),
    })
    .from(payments)
    .where(and(eq(payments.tenantId, tenantId), eq(payments.region, region), eq(payments.status, "succeeded")));
  return { raisedUnits: toUnits(row?.all ?? 0, region), raisedTodayUnits: toUnits(row?.today ?? 0, region) };
}

// ---------------------------------------------------------------------------

export interface ActivityItem {
  id: number;
  type: "new_listing" | "claim" | "raise" | "took_first";
  at: string;
  amountUnits: number | null;
  listing: { slug: string; title: string; logoUrl: string | null };
  other: { slug: string; title: string } | null;
  boardKey: string | null;
}

/** Latest activity on a region's main boards (all-time + today). */
export async function getActivity(db: Db, tenantId: string, region: RegionCode, opts: { limit?: number; now?: Date } = {}): Promise<ActivityItem[]> {
  const now = opts.now ?? new Date();
  const todayKey = boardKey({ region, scope: { type: "region" }, window: { type: "day", date: localDate(now, REGIONS[region].timezone) } });
  const other = alias(listings, "other");
  const rows = await db
    .select({
      id: events.id,
      type: events.type,
      at: events.createdAt,
      amount: events.amountMinor,
      boardKey: events.boardKey,
      slug: listings.slug,
      title: listings.title,
      logoUrl: listings.logoUrl,
      otherSlug: other.slug,
      otherTitle: other.title,
    })
    .from(events)
    .innerJoin(listings, eq(listings.id, events.listingId))
    // Only name the displaced listing while it is still live: hidden or removed ones aren't shown (audit issue 17).
    .leftJoin(other, and(eq(other.id, events.otherListingId), eq(other.status, "live")))
    .where(
      and(
        eq(events.tenantId, tenantId),
        eq(events.region, region),
        eq(listings.status, "live"),
        lt(events.createdAt, new Date(now.getTime() + 60_000)),
        gte(events.createdAt, new Date(now.getTime() - 30 * 86_400_000)),
        or(
          inArray(events.type, ["new_listing", "claim", "raise"]),
          and(eq(events.type, "took_first"), inArray(events.boardKey, [`${region}:all`, todayKey])),
        ),
      ),
    )
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(opts.limit ?? 12);

  return rows.map((r) => ({
    id: r.id,
    type: r.type as ActivityItem["type"],
    at: r.at.toISOString(),
    amountUnits: r.amount === null ? null : toUnits(r.amount, region),
    listing: { slug: r.slug, title: r.title, logoUrl: r.logoUrl },
    other: r.otherSlug ? { slug: r.otherSlug, title: r.otherTitle! } : null,
    boardKey: r.boardKey,
  }));
}

export async function getCategories(db: Db, tenantId: string) {
  return db
    .select({ slug: categories.slug, name: categories.name, emoji: categories.emoji })
    .from(categories)
    .where(eq(categories.tenantId, tenantId))
    .orderBy(categories.sort);
}

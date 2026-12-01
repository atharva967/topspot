/** Listing page read model (prd F-19, appflow §3.5). */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { categories, listingRegionTotals, listings, rankSnapshots } from "@/db/schema";
import { REGION_CODES, type CitySlug, type RegionCode } from "../config/regions";
import { clickCounts, costPerClick, regionClicks } from "../clicks/stats";
import { getStandings } from "../ranking/board-query";
import { minToOvertake, minToTakeFirst } from "../ranking/rules";
import { boardKey, localDate, type BoardRef } from "../ranking/windows";
import { getRegionRules } from "../config/region-rules";

export interface ListingRank {
  boardKey: string;
  label: string;
  rank: number;
  of: number;
  scoreUnits: number;
  /** Total a competitor needs to pass this listing on this board. */
  toOutrankUnits: number;
}

export interface ListingRegionView {
  region: RegionCode;
  totalUnits: number;
  timesRaised: number;
  timesTookFirst: number;
  firstPaidAt: string | null;
  lastPaidAt: string | null;
  /** Real clicks credited to this region, and total paid there ÷ clicks (null until the first click). */
  clicks: number;
  cpcUnits: number | null;
  ranks: ListingRank[];
  history: { at: string; rank: number | null }[];
  neighbours: { rank: number; slug: string; title: string; scoreUnits: number }[];
}

export interface ListingView {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  url: string;
  kind: string;
  city: string | null;
  category: { slug: string; name: string; emoji: string } | null;
  createdAt: string;
  regions: ListingRegionView[];
}

export async function getListingView(db: Db, tenantId: string, slug: string, now = new Date()): Promise<ListingView | null> {
  const [l] = await db
    .select({ l: listings, cat: categories })
    .from(listings)
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(and(eq(listings.tenantId, tenantId), eq(listings.slug, slug), eq(listings.status, "live")));
  if (!l) return null;

  const totals = await db.select().from(listingRegionTotals).where(eq(listingRegionTotals.listingId, l.l.id));
  const regions: ListingRegionView[] = [];
  const counts = (await clickCounts(db, [l.l.id], now)).get(l.l.id);
  const onlyRegion = totals.filter((t) => t.totalMinor > 0).length === 1;

  for (const region of REGION_CODES) {
    const t = totals.find((x) => x.region === region);
    if (!t || t.totalMinor <= 0) continue;
    const rules = await getRegionRules(db, region);
    const date = localDate(now, rules.timezone);
    const refs: { ref: BoardRef; label: string }[] = [
      { ref: { region, scope: { type: "region" }, window: { type: "all" } }, label: `${rules.name} · all-time` },
      { ref: { region, scope: { type: "region" }, window: { type: "day", date } }, label: `${rules.name} · today` },
    ];
    if (l.cat) refs.push({ ref: { region, scope: { type: "category", slug: l.cat.slug }, window: { type: "all" } }, label: `${l.cat.name} · ${rules.name}` });
    if (region === "in" && l.l.city) refs.push({ ref: { region, scope: { type: "city", slug: l.l.city as CitySlug }, window: { type: "all" } }, label: `City · ${l.l.city}` });

    const ranks: ListingRank[] = [];
    let neighbours: ListingRegionView["neighbours"] = [];
    // All boards' standings at once (independent queries; one round trip instead of up to four).
    const allStandings = await Promise.all(refs.map(({ ref }) => getStandings(db, tenantId, ref)));
    for (const [i, { ref, label }] of refs.entries()) {
      const standings = allStandings[i];
      const idx = standings.findIndex((s) => s.listingId === l.l.id);
      if (idx < 0) continue;
      const scoreUnits = Math.floor(standings[idx].totalMinor / rules.minorPerUnit);
      ranks.push({
        boardKey: boardKey(ref),
        label,
        rank: idx + 1,
        of: standings.length,
        scoreUnits,
        toOutrankUnits: idx === 0 ? minToTakeFirst(rules, scoreUnits) : minToOvertake(rules, scoreUnits),
      });
      if (ref.scope.type === "region" && ref.window.type === "all") {
        const around = standings.slice(Math.max(0, idx - 2), idx + 3).filter((s) => s.listingId !== l.l.id);
        const meta = around.length
          ? await db
              .select({ id: listings.id, slug: listings.slug, title: listings.title })
              .from(listings)
              .where(inArray(listings.id, around.map((s) => s.listingId)))
          : [];
        const byId = new Map(meta.map((m) => [m.id, m]));
        neighbours = around.flatMap((s) => {
          const m = byId.get(s.listingId);
          return m ? [{ rank: s.rank, slug: m.slug, title: m.title, scoreUnits: Math.floor(s.totalMinor / rules.minorPerUnit) }] : [];
        });
      }
    }

    const history = await db
      .select({ at: rankSnapshots.createdAt, rank: rankSnapshots.rank })
      .from(rankSnapshots)
      .where(and(eq(rankSnapshots.listingId, l.l.id), eq(rankSnapshots.boardKey, `${region}:all`)))
      .orderBy(asc(rankSnapshots.createdAt))
      .limit(200);

    regions.push({
      region,
      totalUnits: Math.floor(t.totalMinor / rules.minorPerUnit),
      timesRaised: t.timesRaised,
      timesTookFirst: t.firstPlaceCount,
      firstPaidAt: t.firstPaidAt?.toISOString() ?? null,
      lastPaidAt: t.lastPaidAt?.toISOString() ?? null,
      clicks: regionClicks(counts, region, onlyRegion),
      cpcUnits: costPerClick(Math.floor(t.totalMinor / rules.minorPerUnit), counts, region, onlyRegion),
      ranks,
      history: history.map((h) => ({ at: h.at.toISOString(), rank: h.rank })),
      neighbours,
    });
  }

  return {
    id: l.l.id,
    slug: l.l.slug,
    title: l.l.title,
    tagline: l.l.tagline,
    description: l.l.description,
    logoUrl: l.l.logoUrl,
    url: l.l.url,
    kind: l.l.kind,
    city: l.l.city,
    category: l.cat ? { slug: l.cat.slug, name: l.cat.name, emoji: l.cat.emoji } : null,
    createdAt: l.l.createdAt.toISOString(),
    regions,
  };
}

/** Light, clock-free lookup for <title>/<meta> (generateMetadata must not read the time). */
export async function getListingMeta(db: Db, tenantId: string, slug: string) {
  const [l] = await db
    .select({ id: listings.id, title: listings.title, tagline: listings.tagline })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.slug, slug), eq(listings.status, "live")));
  if (!l) return null;
  for (const region of REGION_CODES) {
    const standings = await getStandings(db, tenantId, { region, scope: { type: "region" }, window: { type: "all" } });
    const idx = standings.findIndex((s) => s.listingId === l.id);
    if (idx >= 0) return { ...l, region, rank: idx + 1 };
  }
  return { ...l, region: null, rank: null };
}

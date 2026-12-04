/**
 * Owner dashboard read models (prd F-18, appflow §3.6).
 * Access: OWNER = listing.owner_email (first payer). SUPPORTER = paid for it or follows its alerts.
 * Owners can edit; supporters can view stats and manage their own alerts. Other payers' emails are never shown.
 */
import { and, asc, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertSubscriptions, categories, clicks, listingRegionTotals, listings, payments, rankSnapshots } from "@/db/schema";
import { REGIONS, type RegionCode } from "../config/regions";
import { clickCounts, costPerClick } from "../clicks/stats";
import { DEFAULT_ALERT_RULES, type AlertRules } from "../alerts/detect";
import { getStandingsByKey } from "../ranking/board-query";
import { boardKey, localDate } from "../ranking/windows";

export type Access = "owner" | "supporter";

const DAY = 86_400_000;

/** Listing ids this email can see, with their access level. */
export async function accessibleListings(db: Db, email: string): Promise<Map<string, Access>> {
  const e = email.toLowerCase();
  const [owned, paid, followed] = await Promise.all([
    // A pending (never paid) listing has no owner yet: the first successful payer becomes owner (apply-payment.ts).
    db.select({ id: listings.id }).from(listings).where(and(sql`lower(${listings.ownerEmail}) = ${e}`, ne(listings.status, "pending"))),
    db.selectDistinct({ id: payments.listingId }).from(payments).where(and(sql`lower(${payments.email}) = ${e}`, eq(payments.status, "succeeded"))),
    db.selectDistinct({ id: alertSubscriptions.listingId }).from(alertSubscriptions).where(eq(alertSubscriptions.target, e)),
  ]);
  const map = new Map<string, Access>();
  for (const r of [...paid, ...followed]) map.set(r.id, "supporter");
  for (const r of owned) map.set(r.id, "owner");
  return map;
}

export async function accessFor(db: Db, email: string, listingId: string): Promise<Access | null> {
  return (await accessibleListings(db, email)).get(listingId) ?? null;
}

export interface DashboardRegionSummary {
  region: RegionCode;
  totalUnits: number;
  allTimeRank: number | null;
  allTimeOf: number;
  todayRank: number | null;
  cpcUnits: number | null;
}

export interface DashboardListing {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  logoUrl: string | null;
  url: string;
  status: string;
  access: Access;
  regions: DashboardRegionSummary[];
  clicks: { d7: number; d30: number; all: number };
}

export async function getDashboard(db: Db, email: string, now = new Date()): Promise<DashboardListing[]> {
  const access = await accessibleListings(db, email);
  const ids = [...access.keys()];
  if (!ids.length) return [];
  const [rows, totals, counts] = await Promise.all([
    db.select().from(listings).where(inArray(listings.id, ids)).orderBy(asc(listings.createdAt)),
    db.select().from(listingRegionTotals).where(inArray(listingRegionTotals.listingId, ids)),
    clickCounts(db, ids, now),
  ]);

  const standingsCache = new Map<string, Awaited<ReturnType<typeof getStandingsByKey>>>();
  const standings = async (tenantId: string, key: string) => {
    if (!standingsCache.has(key)) standingsCache.set(key, await getStandingsByKey(db, tenantId, key));
    return standingsCache.get(key)!;
  };

  const out: DashboardListing[] = [];
  for (const l of rows) {
    const mine = totals.filter((t) => t.listingId === l.id && t.totalMinor > 0);
    const regions: DashboardRegionSummary[] = [];
    for (const t of mine) {
      const region = t.region as RegionCode;
      const rules = REGIONS[region];
      const all = await standings(l.tenantId, boardKey({ region, scope: { type: "region" }, window: { type: "all" } }));
      const today = await standings(l.tenantId, boardKey({ region, scope: { type: "region" }, window: { type: "day", date: localDate(now, rules.timezone) } }));
      const totalUnits = Math.floor(t.totalMinor / rules.minorPerUnit);
      regions.push({
        region,
        totalUnits,
        allTimeRank: all.find((s) => s.listingId === l.id)?.rank ?? null,
        allTimeOf: all.length,
        todayRank: today.find((s) => s.listingId === l.id)?.rank ?? null,
        cpcUnits: costPerClick(totalUnits, counts.get(l.id), region, mine.length === 1),
      });
    }
    const c = counts.get(l.id);
    out.push({
      id: l.id,
      slug: l.slug,
      title: l.title,
      tagline: l.tagline,
      logoUrl: l.logoUrl,
      url: l.url,
      status: l.status,
      access: access.get(l.id)!,
      regions,
      clicks: { d7: c?.d7 ?? 0, d30: c?.d30 ?? 0, all: c?.all ?? 0 },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------

export interface ListingDashboard {
  listing: {
    id: string;
    slug: string;
    title: string;
    tagline: string | null;
    description: string | null;
    logoUrl: string | null;
    url: string;
    status: string;
    categorySlug: string | null;
    city: string | null;
    moderation: unknown;
  };
  access: Access;
  summary: DashboardListing;
  rankHistory: Record<string, { at: string; rank: number | null }[]>;
  clicksByDay: { day: string; clicks: number }[];
  topReferrers: { host: string; clicks: number }[];
  topCountries: { country: string; clicks: number }[];
  payments: { at: string; region: RegionCode; amountUnits: number; kind: string; status: string; ledgerRef: string | null; yours: boolean }[];
  alerts: { subscribed: boolean; rules: AlertRules; mutedUntil: string | null };
  categories: { slug: string; name: string; emoji: string }[];
}

export async function getListingDashboard(db: Db, email: string, slug: string, now = new Date()): Promise<ListingDashboard | null> {
  const [l] = await db.select().from(listings).where(eq(listings.slug, slug));
  if (!l) return null;
  const access = await accessFor(db, email, l.id);
  if (!access) return null;
  const e = email.toLowerCase();
  const summary = (await getDashboard(db, e, now)).find((d) => d.id === l.id)!;

  const since = new Date(now.getTime() - 30 * DAY);
  const [cat, snaps, byDay, refs, countries, pays, sub, cats] = await Promise.all([
    l.categoryId ? db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, l.categoryId)) : Promise.resolve([]),
    db
      .select({ key: rankSnapshots.boardKey, at: rankSnapshots.createdAt, rank: rankSnapshots.rank })
      .from(rankSnapshots)
      .where(and(eq(rankSnapshots.listingId, l.id), or(eq(rankSnapshots.boardKey, "in:all"), eq(rankSnapshots.boardKey, "global:all"))))
      .orderBy(asc(rankSnapshots.createdAt))
      .limit(500),
    db
      .select({ day: sql<string>`to_char(date_trunc('day', ${clicks.ts}), 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` })
      .from(clicks)
      .where(and(eq(clicks.listingId, l.id), eq(clicks.isBot, false), gte(clicks.ts, since)))
      .groupBy(sql`1`),
    db
      .select({ host: clicks.referrerHost, n: sql<number>`count(*)::int` })
      .from(clicks)
      .where(and(eq(clicks.listingId, l.id), eq(clicks.isBot, false), gte(clicks.ts, since)))
      .groupBy(clicks.referrerHost)
      .orderBy(desc(sql`2`))
      .limit(6),
    db
      .select({ country: clicks.country, n: sql<number>`count(*)::int` })
      .from(clicks)
      .where(and(eq(clicks.listingId, l.id), eq(clicks.isBot, false), gte(clicks.ts, since)))
      .groupBy(clicks.country)
      .orderBy(desc(sql`2`))
      .limit(6),
    db.select().from(payments).where(eq(payments.listingId, l.id)).orderBy(desc(payments.createdAt)).limit(100),
    db
      .select()
      .from(alertSubscriptions)
      .where(and(eq(alertSubscriptions.listingId, l.id), eq(alertSubscriptions.channel, "email"), eq(alertSubscriptions.target, e))),
    db.select({ slug: categories.slug, name: categories.name, emoji: categories.emoji }).from(categories).where(eq(categories.tenantId, l.tenantId)).orderBy(asc(categories.sort)),
  ]);

  const dayMap = new Map(byDay.map((d) => [d.day, d.n]));
  const clicksByDay = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now.getTime() - (29 - i) * DAY).toISOString().slice(0, 10);
    return { day: d, clicks: dayMap.get(d) ?? 0 };
  });
  const rankHistory: ListingDashboard["rankHistory"] = {};
  for (const s of snaps) (rankHistory[s.key] ??= []).push({ at: s.at.toISOString(), rank: s.rank });

  return {
    listing: {
      id: l.id,
      slug: l.slug,
      title: l.title,
      tagline: l.tagline,
      description: l.description,
      logoUrl: l.logoUrl,
      url: l.url,
      status: l.status,
      categorySlug: cat[0]?.slug ?? null,
      city: l.city,
      moderation: l.moderation,
    },
    access,
    summary,
    rankHistory,
    clicksByDay,
    topReferrers: refs.map((r) => ({ host: r.host ?? "Direct / unknown", clicks: r.n })),
    topCountries: countries.map((c) => ({ country: c.country ?? "??", clicks: c.n })),
    payments: pays
      .filter((p) => p.status !== "created" && p.status !== "expired")
      .map((p) => {
        const rules = REGIONS[p.region as RegionCode];
        return {
          at: (p.succeededAt ?? p.createdAt).toISOString(),
          region: rules.code,
          amountUnits: Math.floor(p.amountMinor / rules.minorPerUnit),
          kind: p.kind,
          status: p.status,
          ledgerRef: p.ledgerRef,
          yours: p.email.toLowerCase() === e,
        };
      }),
    alerts: {
      subscribed: sub.length > 0 && !(sub[0].mutedUntil && sub[0].mutedUntil > now),
      rules: (sub[0]?.rules as AlertRules) ?? DEFAULT_ALERT_RULES,
      mutedUntil: sub[0]?.mutedUntil && sub[0].mutedUntil > now ? sub[0].mutedUntil.toISOString() : null,
    },
    categories: cats,
  };
}

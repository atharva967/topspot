/**
 * SEO & AI-search surfaces (prd F-26, techspec §14): canonical/OG metadata, sitemap entries, llms.txt.
 */
import type { Metadata, MetadataRoute } from "next";
import { and, desc, eq, gt, gte, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { categories, listingRegionTotals, listings, payments } from "@/db/schema";
import { REGION_CODES, REGIONS, type RegionCode, type RegionRules } from "../config/regions";
import { formatUnits } from "../money";
import { isStaging, stagingAppUrl } from "../staging";
import { getStandings } from "../ranking/board-query";

/** Public base URL (no trailing slash). Plain env read so it also works in static metadata. */
export function siteUrl(): string {
  const staging = isStaging() ? stagingAppUrl() : undefined;
  return (staging || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** Title + description + canonical + Open Graph/Twitter text for a public page. `title` is the short title. */
export function pageMeta(p: { title: string; description: string; path: string; languages?: Record<string, string> }): Metadata {
  const hasBrand = p.title.includes("TopSpot");
  const full = hasBrand ? p.title : `${p.title} · TopSpot`;
  return {
    title: hasBrand ? { absolute: p.title } : p.title,
    description: p.description,
    alternates: { canonical: p.path, ...(p.languages ? { languages: p.languages } : {}) },
    openGraph: { title: full, description: p.description, url: p.path, siteName: "TopSpot", type: "website" },
    twitter: { card: "summary_large_image", title: full, description: p.description },
  };
}

/** hreflang pair for the two region boards (India = en-IN, Global = everyone else). */
export const REGION_LANGUAGES = { "en-IN": "/in", en: "/global", "x-default": "/global" };

/** Days (in each board's own timezone) that had payments, newest first: the daily archive pages worth indexing. */
async function archiveDays(db: Db, tenantId: string, region: RegionCode, sinceDays: number, now: Date) {
  const tz = REGIONS[region].timezone;
  const rows = await db
    .selectDistinct({ day: sql<string>`to_char(${payments.succeededAt} at time zone ${tz}, 'YYYY-MM-DD')` })
    .from(payments)
    .where(
      and(
        eq(payments.tenantId, tenantId),
        eq(payments.region, region),
        eq(payments.status, "succeeded"),
        isNotNull(payments.succeededAt),
        gte(payments.succeededAt, new Date(now.getTime() - sinceDays * 86_400_000)),
      ),
    );
  return rows.map((r) => r.day).sort((a, b) => b.localeCompare(a));
}

export async function sitemapEntries(db: Db, tenantId: string, now = new Date()): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const out: MetadataRoute.Sitemap = [];
  for (const region of REGION_CODES) {
    out.push({ url: `${base}/${region}`, changeFrequency: "hourly", priority: 1 });
    out.push({ url: `${base}/${region}/today`, changeFrequency: "hourly", priority: 0.8 });
  }
  out.push({ url: `${base}/ledger`, changeFrequency: "hourly", priority: 0.5 });
  for (const path of ["/rules", "/faq", "/about", "/contact"]) out.push({ url: `${base}${path}`, changeFrequency: "monthly", priority: 0.5 });
  for (const path of ["/terms", "/privacy", "/refunds"]) out.push({ url: `${base}${path}`, changeFrequency: "yearly", priority: 0.2 });

  // Category and city boards only when they have someone on them (no thin, empty pages).
  const scoped = await db
    .selectDistinct({ region: listingRegionTotals.region, category: categories.slug, city: listings.city })
    .from(listingRegionTotals)
    .innerJoin(listings, eq(listings.id, listingRegionTotals.listingId))
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(and(eq(listings.tenantId, tenantId), eq(listings.status, "live"), gt(listingRegionTotals.totalMinor, 0)));
  const seen = new Set<string>();
  for (const s of scoped) {
    const paths = [s.category ? `/${s.region}/c/${s.category}` : null, s.region === "in" && s.city ? `/in/city/${s.city}` : null];
    for (const p of paths) {
      if (p && !seen.has(p)) {
        seen.add(p);
        out.push({ url: `${base}${p}`, changeFrequency: "daily", priority: 0.6 });
      }
    }
  }

  const live = await db
    .select({ slug: listings.slug, updatedAt: listings.updatedAt, paidAt: sql<Date | null>`max(${listingRegionTotals.lastPaidAt})` })
    .from(listings)
    .innerJoin(listingRegionTotals, eq(listingRegionTotals.listingId, listings.id))
    .where(and(eq(listings.tenantId, tenantId), eq(listings.status, "live"), gt(listingRegionTotals.totalMinor, 0)))
    .groupBy(listings.id)
    .orderBy(desc(sql`max(${listingRegionTotals.lastPaidAt})`))
    .limit(45_000);
  for (const l of live) {
    const paid = l.paidAt ? new Date(l.paidAt) : null;
    out.push({ url: `${base}/p/${l.slug}`, lastModified: paid && paid > l.updatedAt ? paid : l.updatedAt, changeFrequency: "daily", priority: 0.7 });
  }

  for (const region of REGION_CODES) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: REGIONS[region].timezone }).format(now);
    for (const day of await archiveDays(db, tenantId, region, 90, now)) {
      if (day < today) out.push({ url: `${base}/${region}/day/${day}`, changeFrequency: "yearly", priority: 0.3 });
    }
  }
  return out;
}

export interface TopListing {
  rank: number;
  slug: string;
  title: string;
  tagline: string | null;
  totalUnits: number;
}

export async function topListings(db: Db, tenantId: string, region: RegionCode, limit: number): Promise<TopListing[]> {
  const standings = (await getStandings(db, tenantId, { region, scope: { type: "region" }, window: { type: "all" } })).slice(0, limit);
  if (!standings.length) return [];
  const meta = await db
    .select({ id: listings.id, slug: listings.slug, title: listings.title, tagline: listings.tagline })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.status, "live")));
  const byId = new Map(meta.map((m) => [m.id, m]));
  return standings.flatMap((s) => {
    const m = byId.get(s.listingId);
    return m ? [{ rank: s.rank, slug: m.slug, title: m.title, tagline: m.tagline, totalUnits: Math.floor(s.totalMinor / REGIONS[region].minorPerUnit) }] : [];
  });
}

/** One line of user text, safe inside Markdown link text. */
const md = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/([[\]\\`*_])/g, "\\$1").trim();

/** llms.txt (llmstxt.org): what TopSpot is, the rules, and the live top 50 per board. */
export function llmsText(base: string, tops: Record<RegionCode, TopListing[]>, generatedAt: Date, rules: Record<RegionCode, RegionRules> = REGIONS): string {
  const lines = [
    "# TopSpot",
    "",
    "> TopSpot is a public leaderboard where rank is what you pay. Makers pay to list a product, website or social handle; the more money paid in total, the higher the rank. Paid placement is advertising, not an endorsement.",
    "",
    "There are two boards: India (INR, pay with UPI) and Global (USD). Each has an all-time board, a daily board, category boards and (India) city boards.",
    "",
    "## Rules",
    "",
    "- Rank = total amount paid for a listing on that board. Ties go to whoever reached the amount first.",
    ...REGION_CODES.map((r) => {
      const x = rules[r];
      return `- ${x.name}: listing from ${formatUnits(x.minBidUnits, x)}, raises from ${formatUnits(x.raiseStepUnits, x)}; taking #1 costs the current #1's total + ${formatUnits(x.takeFirstAbsUnits, x)} or +${Math.round(x.takeFirstPct * 100)}%, whichever is more. "Today" resets at midnight ${x.timezone === "UTC" ? "UTC" : "IST"}.`;
    }),
    "- Money is never refunded for being outbid. Every payment is listed on the public ledger.",
    "- Clicks shown on listings are real visitor clicks; bots and repeat clicks within 30 minutes are not counted.",
    "",
    "## Pages",
    "",
    `- [India board](${base}/in): all-time ranking in INR`,
    `- [Global board](${base}/global): all-time ranking in USD`,
    `- [Public ledger](${base}/ledger): every payment, also as [CSV](${base}/ledger.csv)`,
    `- [Rules](${base}/rules) · [FAQ](${base}/faq) · [Terms](${base}/terms) · [Privacy](${base}/privacy) · [Refund policy](${base}/refunds) · [Contact](${base}/contact)`,
  ];
  for (const r of REGION_CODES) {
    const x = REGIONS[r];
    lines.push("", `## ${x.name} board — top ${tops[r].length}`, "");
    if (!tops[r].length) lines.push("- (no listings yet)");
    for (const t of tops[r]) {
      lines.push(`${t.rank}. [${md(t.title)}](${base}/p/${t.slug}): ${formatUnits(t.totalUnits, x)} total${t.tagline ? ` — ${md(t.tagline)}` : ""}`);
    }
  }
  lines.push("", `Updated ${generatedAt.toISOString()}.`, "");
  return lines.join("\n");
}

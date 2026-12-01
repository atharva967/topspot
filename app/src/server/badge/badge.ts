/**
 * Embeddable live rank badge (prd F-20, techspec §11: GET /badge/[slug].svg?region=&theme=).
 * Owners paste it on their site / README; it always shows the current all-time rank and links to the listing page.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings } from "@/db/schema";
import { REGION_CODES, REGIONS, type RegionCode } from "../config/regions";
import { getStandings } from "../ranking/board-query";

export type BadgeTheme = "dark" | "light";

export interface BadgeInfo {
  slug: string;
  title: string;
  region: RegionCode;
  rank: number;
  of: number;
}

/** Best all-time rank (or the requested region's). Null if the listing isn't live or isn't ranked. */
export async function getBadgeInfo(db: Db, tenantId: string, slug: string, preferred?: RegionCode | null): Promise<BadgeInfo | null> {
  const [l] = await db
    .select({ id: listings.id, title: listings.title, slug: listings.slug })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.slug, slug), eq(listings.status, "live")));
  if (!l) return null;
  let best: BadgeInfo | null = null;
  for (const region of preferred ? [preferred] : REGION_CODES) {
    const standings = await getStandings(db, tenantId, { region, scope: { type: "region" }, window: { type: "all" } });
    const me = standings.find((s) => s.listingId === l.id);
    if (me && (!best || me.rank < best.rank)) best = { slug: l.slug, title: l.title, region, rank: me.rank, of: standings.length };
  }
  return best;
}

const GRADIENTS: Record<RegionCode, [string, string]> = {
  in: ["#f26b1d", "#f5a524"],
  global: ["#6d4aff", "#3b82f6"],
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Rough text width for 11px bold Verdana-like text (no font metrics on the server). */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    if ("iljtf.,:;!|' ·1".includes(ch)) w += 4;
    else if ("MW#@%mw".includes(ch)) w += 10;
    else if (/[A-Z0-9]/.test(ch)) w += 7.6;
    else w += 6.6;
  }
  return Math.ceil(w);
}

export function badgeValue(info: BadgeInfo | null): string {
  return info ? `#${info.rank} · ${REGIONS[info.region].name}` : "not ranked";
}

export function renderBadgeSvg(info: BadgeInfo | null, theme: BadgeTheme = "dark"): string {
  const label = "TopSpot";
  const value = badgeValue(info);
  const h = 28;
  const iconW = 22;
  const leftW = 10 + iconW + textWidth(label) + 10;
  const rightW = 12 + textWidth(value) + 12;
  const w = leftW + rightW;
  const [c1, c2] = info ? GRADIENTS[info.region] : ["#8a8798", "#a3a0b0"];
  const leftBg = theme === "light" ? "#f3f1ec" : "#18161f";
  const leftFg = theme === "light" ? "#18161f" : "#ffffff";
  const title = info ? `${info.title} is #${info.rank} of ${info.of} on the TopSpot ${REGIONS[info.region].name} board` : "TopSpot leaderboard";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="${h}" rx="7"/></clipPath>
</defs>
<g clip-path="url(#r)">
<rect width="${leftW}" height="${h}" fill="${leftBg}"/>
<rect x="${leftW}" width="${rightW}" height="${h}" fill="url(#g)"/>
</g>
<g transform="translate(10 6)">
<rect width="16" height="16" rx="4" fill="url(#g)"/>
<rect x="3" y="9" width="2.6" height="4" rx=".8" fill="#fff"/>
<rect x="6.7" y="5" width="2.6" height="8" rx=".8" fill="#fff"/>
<rect x="10.4" y="10" width="2.6" height="3" rx=".8" fill="#fff" opacity=".6"/>
</g>
<g font-family="Verdana,DejaVu Sans,Segoe UI,sans-serif" font-size="11" font-weight="700">
<text x="${10 + iconW}" y="18" fill="${leftFg}">${esc(label)}</text>
<text x="${leftW + 12}" y="18" fill="#ffffff">${esc(value)}</text>
</g>
</svg>`;
}

/** Copy-paste snippets for the owner. The link carries utm_source=badge so we can see badge traffic. */
export function badgeEmbed(appUrl: string, slug: string, title: string) {
  const base = appUrl.replace(/\/$/, "");
  const imageUrl = `${base}/badge/${encodeURIComponent(slug)}.svg`;
  const linkUrl = `${base}/p/${encodeURIComponent(slug)}?utm_source=badge`;
  const alt = `${title} on TopSpot`;
  return {
    imageUrl,
    linkUrl,
    html: `<a href="${esc(linkUrl)}" target="_blank" rel="noopener"><img src="${esc(imageUrl)}" alt="${esc(alt)}" height="28"></a>`,
    markdown: `[![${alt.replace(/[[\]]/g, "")}](${imageUrl})](${linkUrl})`,
  };
}

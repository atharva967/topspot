import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getBadgeInfo, renderBadgeSvg } from "@/server/badge/badge";
import { isRegionCode } from "@/server/config/regions";
import { getDefaultTenantId } from "@/server/tenant";

/**
 * GET /badge/:slug.svg?region=in|global&theme=dark|light — live rank badge (prd F-20).
 * Cached 5 minutes at the edge. Always answers with an image (a "not ranked" badge if unknown), so
 * embeds never show a broken picture.
 */
export async function GET(req: Request, ctx: RouteContext<"/badge/[slug]">) {
  await connection();
  const { slug: raw } = await ctx.params;
  const slug = raw.replace(/\.svg$/i, "").toLowerCase();
  const q = new URL(req.url).searchParams;
  const region = q.get("region");
  const theme = q.get("theme") === "light" ? "light" : "dark";

  const db = getDb();
  const info = /^[a-z0-9-]{1,120}$/.test(slug) ? await getBadgeInfo(db, await getDefaultTenantId(db), slug, isRegionCode(region) ? region : null) : null;

  return new Response(renderBadgeSvg(info, theme), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
      // The SVG is pure markup: no scripts, no external loads, even if opened directly.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
    },
  });
}

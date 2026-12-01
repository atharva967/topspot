import { connection } from "next/server";
import { getDb } from "@/db/client";
import { REGION_CODES, type RegionCode, type RegionRules } from "@/server/config/regions";
import { getRegionRules } from "@/server/config/region-rules";
import { llmsText, siteUrl, topListings, type TopListing } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";

/** GET /llms.txt — plain-text summary + live top 50 per board for AI assistants (prd F-26). Cached 1 h. */
export async function GET() {
  await connection();
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const tops = Object.fromEntries(await Promise.all(REGION_CODES.map(async (r) => [r, await topListings(db, tenantId, r, 50)] as const))) as Record<
    RegionCode,
    TopListing[]
  >;
  const rules = Object.fromEntries(await Promise.all(REGION_CODES.map(async (r) => [r, await getRegionRules(db, r)] as const))) as Record<RegionCode, RegionRules>;
  return new Response(llmsText(siteUrl(), tops, new Date(), rules), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600, s-maxage=3600" },
  });
}

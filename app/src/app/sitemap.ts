import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { sitemapEntries } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";

/**
 * /sitemap.xml — boards, non-empty category/city boards, live listings, the ledger and the last 90 days
 * of daily archives. One file is enough until ~45k listings (limit is 50k URLs); split with
 * generateSitemaps() past that (techspec §14).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const db = getDb();
  return sitemapEntries(db, await getDefaultTenantId(db));
}

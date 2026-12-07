/**
 * Fast "does this listing page exist?" check, used by Proxy before the listing page renders.
 * With Cache Components the page sends its shell (and a 200) before it can look the listing up,
 * so a real 404 has to be decided here. Same rule as getListingView: the slug exists and is live.
 * Kept in its own small module so Proxy doesn't load the ranking code.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings } from "@/db/schema";
import { getDefaultTenantId } from "../tenant";

export async function isLiveListingSlug(db: Db, slug: string): Promise<boolean> {
  const tenantId = await getDefaultTenantId(db);
  const [row] = await db
    .select({ id: listings.id })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.slug, slug), eq(listings.status, "live")))
    .limit(1);
  return !!row;
}

/** The slug from a `/p/<slug>` path (one segment only), decoded; null for anything else. */
export function listingSlugFromPath(pathname: string): string | null {
  const m = /^\/p\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null; // malformed %-escape: let the page handle it
  }
}

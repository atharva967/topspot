import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listingRegionTotals, listings } from "@/db/schema";
import { parseListingInput } from "@/server/listings/identity";
import { makeMetadataFetcher, type ListingMetadata } from "@/server/listings/metadata";
import { getDefaultTenantId } from "@/server/tenant";

/** Tiny in-process cache so typing doesn't refetch the same site (10 min, 500 entries). */
const cache = new Map<string, { at: number; meta: ListingMetadata }>();
const TTL = 10 * 60_000;
const fetchMeta = makeMetadataFetcher({ timeoutMs: 3500 });

/**
 * GET /api/resolve?input=acme.in — what the claim box shows while typing:
 * normalized identity, existing listing (with totals per region) or fetched title/logo.
 */
export async function GET(req: Request) {
  const input = new URL(req.url).searchParams.get("input")?.slice(0, 2048) ?? "";
  const parsed = parseListingInput(input);
  if (!parsed.ok) {
    if (parsed.code === "SHORTENER") return NextResponse.json({ ok: true, shortLink: true, display: input });
    return NextResponse.json({ ok: false, code: parsed.code, message: parsed.message });
  }
  const identity = parsed.identity;
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const [existing] = await db
    .select({ id: listings.id, slug: listings.slug, title: listings.title, tagline: listings.tagline, logoUrl: listings.logoUrl, status: listings.status })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.identityKey, identity.key)));

  if (existing && existing.status !== "pending") {
    const totals = await db
      .select({ region: listingRegionTotals.region, totalMinor: listingRegionTotals.totalMinor })
      .from(listingRegionTotals)
      .where(eq(listingRegionTotals.listingId, existing.id));
    return NextResponse.json({
      ok: true,
      display: identity.display,
      kind: identity.kind,
      existing: {
        slug: existing.slug,
        title: existing.title,
        tagline: existing.tagline,
        logoUrl: existing.logoUrl,
        available: existing.status === "live",
        totals: Object.fromEntries(totals.map((t) => [t.region, Math.floor(t.totalMinor / 100)])),
      },
    });
  }

  const hit = cache.get(identity.key);
  let meta = hit && Date.now() - hit.at < TTL ? hit.meta : null;
  if (!meta) {
    meta = await fetchMeta(identity);
    cache.set(identity.key, { at: Date.now(), meta });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return NextResponse.json({
    ok: true,
    display: identity.display,
    kind: identity.kind,
    preview: { title: meta.title, tagline: meta.tagline, logoUrl: meta.logoUrl },
  });
}

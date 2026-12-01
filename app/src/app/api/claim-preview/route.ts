import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { categories, listingRegionTotals, listings } from "@/db/schema";
import { INDIA_CITIES, REGION_CODES, type CitySlug } from "@/server/config/regions";
import { parseListingInput } from "@/server/listings/identity";
import { previewClaim } from "@/server/ranking/preview";
import { getDefaultTenantId } from "@/server/tenant";

const query = z.object({
  region: z.enum(REGION_CODES),
  amount: z.coerce.number().int().positive().max(100_000_000),
  input: z.string().max(2048).optional(),
  category: z.string().regex(/^[a-z0-9-]+$/).optional(),
  city: z.enum(INDIA_CITIES).optional(),
});

/** GET /api/claim-preview?region=in&amount=2600&input=acme.com&category=saas&city=jaipur — techspec §5.4 */
export async function GET(req: Request) {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = query.safeParse(params);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const q = parsed.data;

  const db = getDb();
  const tenantId = await getDefaultTenantId(db);

  // No network here (runs on every keystroke): parse only; short links resolve at claim time.
  let listingId: string | null = null;
  let currentTotalMinor = 0;
  let categorySlug: string | null = q.category ?? null;
  let city: CitySlug | null = q.region === "in" ? (q.city ?? null) : null;
  const identity = q.input ? parseListingInput(q.input) : null;
  if (identity?.ok) {
    const [row] = await db
      .select({ id: listings.id, total: listingRegionTotals.totalMinor, status: listings.status, cat: categories.slug, city: listings.city })
      .from(listings)
      .leftJoin(listingRegionTotals, and(eq(listingRegionTotals.listingId, listings.id), eq(listingRegionTotals.region, q.region)))
      .leftJoin(categories, eq(categories.id, listings.categoryId))
      .where(and(eq(listings.tenantId, tenantId), eq(listings.identityKey, identity.identity.key)));
    listingId = row?.id ?? null;
    currentTotalMinor = row?.total ?? 0;
    if (row?.status === "live") {
      categorySlug = row.cat;
      city = q.region === "in" ? ((row.city as CitySlug | null) ?? null) : null;
    }
  }

  const preview = await previewClaim(db, {
    tenantId,
    region: q.region,
    listingId,
    currentTotalMinor,
    newTotalUnits: q.amount,
    categorySlug,
    city,
  });
  return NextResponse.json(
    { ...preview, identity: identity?.ok ? { key: identity.identity.key, display: identity.identity.display, existing: !!listingId } : null },
    { headers: { "cache-control": "no-store" } },
  );
}

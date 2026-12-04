/**
 * What the claim box shows while someone types (GET /api/resolve): the normalized identity, the existing
 * live listing with its totals, or a fetched title/logo for a new one.
 *
 * Security audit fixes:
 *  - issue 10: public and login-free, so each caller has a lookup budget, and a smaller one for lookups
 *    that fetch an outside page (past it the plain name is shown and nothing is fetched)
 *  - issue 16: hidden or removed listings reveal nothing (no title, tagline, logo or totals)
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listingRegionTotals, listings } from "@/db/schema";
import { parseListingInput } from "../listings/identity";
import type { ListingMetadata, MetadataFetcher } from "../listings/metadata";
import { hit } from "../security/rate-limit";
import { getDefaultTenantId } from "../tenant";

export interface ResolveDeps {
  db: Db;
  fetchMetadata: MetadataFetcher;
  /** Hashed caller identity (IP) for the rate limits. */
  caller: string | null;
  cache?: Map<string, { at: number; meta: ListingMetadata }>;
  now?: () => Date;
}

export interface ResolveResponse {
  status: number;
  headers?: Record<string, string>;
  body: Record<string, unknown>;
}

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 500;

export async function resolveClaimInput(deps: ResolveDeps, rawInput: string): Promise<ResolveResponse> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();
  const input = rawInput.slice(0, 2048);

  const limit = await hit(db, "resolvePerIp", deps.caller, now);
  if (!limit.ok) {
    return {
      status: 429,
      headers: { "retry-after": String(limit.retryAfterSec) },
      body: { ok: false, code: "RATE_LIMITED", message: "Slow down a little and try again in a minute." },
    };
  }

  const parsed = parseListingInput(input);
  if (!parsed.ok) {
    if (parsed.code === "SHORTENER") return { status: 200, body: { ok: true, shortLink: true, display: input } };
    return { status: 200, body: { ok: false, code: parsed.code, message: parsed.message } };
  }
  const identity = parsed.identity;
  const tenantId = await getDefaultTenantId(db);
  const [existing] = await db
    .select({ id: listings.id, slug: listings.slug, title: listings.title, tagline: listings.tagline, logoUrl: listings.logoUrl, status: listings.status })
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.identityKey, identity.key)));

  if (existing && (existing.status === "hidden" || existing.status === "rejected")) {
    return { status: 200, body: { ok: false, code: "UNAVAILABLE", message: "This listing can't receive new bids." } };
  }

  if (existing && existing.status === "live") {
    const totals = await db
      .select({ region: listingRegionTotals.region, totalMinor: listingRegionTotals.totalMinor })
      .from(listingRegionTotals)
      .where(eq(listingRegionTotals.listingId, existing.id));
    return {
      status: 200,
      body: {
        ok: true,
        display: identity.display,
        kind: identity.kind,
        existing: {
          slug: existing.slug,
          title: existing.title,
          tagline: existing.tagline,
          logoUrl: existing.logoUrl,
          available: true,
          totals: Object.fromEntries(totals.map((t) => [t.region, Math.floor(t.totalMinor / 100)])),
        },
      },
    };
  }

  const cached = deps.cache?.get(identity.key);
  let meta = cached && now.getTime() - cached.at < CACHE_TTL_MS ? cached.meta : null;
  if (!meta) {
    const fetchLimit = await hit(db, "resolveFetchPerIp", deps.caller, now);
    if (!fetchLimit.ok) {
      return { status: 200, body: { ok: true, display: identity.display, kind: identity.kind, preview: { title: identity.display, tagline: null, logoUrl: null } } };
    }
    meta = await deps.fetchMetadata(identity);
    if (deps.cache) {
      deps.cache.set(identity.key, { at: now.getTime(), meta });
      if (deps.cache.size > CACHE_MAX) deps.cache.delete(deps.cache.keys().next().value!);
    }
  }
  return {
    status: 200,
    body: { ok: true, display: identity.display, kind: identity.kind, preview: { title: meta.title, tagline: meta.tagline, logoUrl: meta.logoUrl } },
  };
}

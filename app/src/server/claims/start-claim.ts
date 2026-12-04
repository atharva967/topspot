/**
 * startClaim — techspec.md §11.1, appflow.md §4.1.
 * input → identity → (new listing: metadata + moderation) → pricing rules → payment row → provider checkout.
 * Nothing here changes a rank: that only happens when the provider's webhook confirms the payment.
 */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { categories, listingRegionTotals, listings, payments } from "@/db/schema";
import { INDIA_CITIES, REGION_CODES, type CitySlug } from "../config/regions";
import { formatUnits, unitsToMinor } from "../money";
import { slugForKey } from "../listings/identity";
import type { MetadataFetcher } from "../listings/metadata";
import { moderateListing, type SafeBrowsingCheck } from "../listings/moderation";
import { resolveListingInput } from "../listings/resolve";
import type { PaymentProvider } from "../payments/provider";
import { previewClaim } from "../ranking/preview";
import { bidErrorMessage } from "../ranking/rules";
import { getDefaultTenantId } from "../tenant";
import { verifyLink } from "../alerts/tokens";
import { getRegionRules } from "../config/region-rules";
import { hitAll, mailboxKey } from "../security/rate-limit";

export const startClaimSchema = z.object({
  input: z.string().trim().min(1, "Paste a website, app link or @handle.").max(2048),
  region: z.enum(REGION_CODES),
  /** The listing's NEW all-time total in this region, in whole units. */
  amountUnits: z.coerce.number().int("Amount must be a whole number.").positive(),
  categorySlug: z.string().regex(/^[a-z0-9-]+$/),
  city: z.enum(INDIA_CITIES).optional().nullable(),
  email: z.email("Enter a valid email.").max(254).transform((e) => e.toLowerCase()),
  termsAccepted: z.literal(true, { error: "Please accept the rules and terms." }),
  /** Signed link from an outbid alert — marks the payment as a "retake" (alert → retake conversion). */
  retakeToken: z.string().max(2000).optional().nullable(),
});
export type StartClaimInput = z.input<typeof startClaimSchema>;

export type StartClaimError =
  | "INVALID_INPUT"
  | "INVALID_LISTING"
  | "UNKNOWN_CATEGORY"
  | "LISTING_UNAVAILABLE"
  | "REJECTED_CONTENT"
  | "INVALID_AMOUNT"
  | "CHECKOUT_FAILED"
  | "RATE_LIMITED";

export type StartClaimResult =
  | { ok: true; paymentId: string; checkoutUrl: string; listingSlug: string; chargeUnits: number }
  | { ok: false; code: StartClaimError; message: string; field?: string };

export interface StartClaimDeps {
  db: Db;
  provider: PaymentProvider;
  appUrl: string;
  fetchMetadata: MetadataFetcher;
  safeBrowsing?: SafeBrowsingCheck | null;
  /**
   * Hash of client IP / UA for abuse tracking (never stored raw).
   * When ipHash is set (every real request), claim starts are rate-limited per caller and per email.
   */
  ipHash?: string | null;
  uaHash?: string | null;
  /** Secret for verifying retake links (optional: without it retake tokens are ignored). */
  retakeSecret?: string;
  now?: () => Date;
}

export function hashForAbuse(value: string | null | undefined, salt: string): string | null {
  return value ? createHash("sha256").update(`${salt}:${value}`).digest("hex").slice(0, 32) : null;
}

const fail = (code: StartClaimError, message: string, field?: string): StartClaimResult => ({ ok: false, code, message, field });

async function uniqueSlug(db: Db, base: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const [hit] = await db.select({ id: listings.id }).from(listings).where(eq(listings.slug, candidate));
    if (!hit) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function startClaim(deps: StartClaimDeps, rawInput: unknown): Promise<StartClaimResult> {
  const parsed = startClaimSchema.safeParse(rawInput);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail("INVALID_INPUT", issue.message, issue.path.join("."));
  }
  const input = parsed.data;
  const { db } = deps;
  const now = deps.now?.() ?? new Date();
  // Each claim can create a real checkout and outside lookups, so callers get a budget (audit issue 9).
  if (deps.ipHash) {
    const limit = await hitAll(db, [["claimPerIp", deps.ipHash], ["claimPerEmail", mailboxKey(input.email)]], now);
    if (!limit.ok) {
      return fail("RATE_LIMITED", `Too many attempts just now. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`);
    }
  }
  const region = await getRegionRules(db, input.region);
  const city: CitySlug | null = input.region === "in" ? (input.city ?? null) : null;
  const fmt = (n: number) => formatUnits(n, region);

  const tenantId = await getDefaultTenantId(db);

  const [category] = await db
    .select({ id: categories.id, slug: categories.slug })
    .from(categories)
    .where(and(eq(categories.tenantId, tenantId), eq(categories.slug, input.categorySlug)));
  if (!category) return fail("UNKNOWN_CATEGORY", "Pick a category.", "categorySlug");

  const resolved = await resolveListingInput(input.input);
  if (!resolved.ok) return fail("INVALID_LISTING", resolved.message, "input");
  const identity = resolved.identity;

  // Existing listing? (same identity = same listing, whoever pays)
  let [listing] = await db
    .select()
    .from(listings)
    .where(and(eq(listings.tenantId, tenantId), eq(listings.identityKey, identity.key)));
  if (listing && (listing.status === "hidden" || listing.status === "rejected")) {
    return fail("LISTING_UNAVAILABLE", "This listing can't receive new bids. Contact support if you think that's a mistake.", "input");
  }

  const [totals] = listing
    ? await db
        .select({ totalMinor: listingRegionTotals.totalMinor })
        .from(listingRegionTotals)
        .where(and(eq(listingRegionTotals.listingId, listing.id), eq(listingRegionTotals.region, input.region)))
    : [];
  const currentTotalMinor = totals?.totalMinor ?? 0;

  // Category / city of an already-live listing are owner-edited in the dashboard, not by bidders.
  const isLive = listing?.status === "live";
  const preview = await previewClaim(db, {
    tenantId,
    region: input.region,
    listingId: listing?.id ?? null,
    currentTotalMinor,
    newTotalUnits: input.amountUnits,
    categorySlug: isLive ? await categorySlugOf(db, listing.categoryId) : category.slug,
    city: isLive ? ((listing.city as CitySlug | null) ?? null) : city,
    now,
  });
  if (!preview.check.ok) return fail("INVALID_AMOUNT", bidErrorMessage(preview.check, fmt), "amountUnits");
  const check = preview.check;

  if (!listing || listing.status === "pending") {
    const meta = await deps.fetchMetadata(identity);
    const moderation = await moderateListing(db, identity, meta, { safeBrowsing: deps.safeBrowsing });
    if (moderation.verdict === "reject") {
      return fail("REJECTED_CONTENT", "This link can't be listed under our rules (adult, gambling, malware or banned site).", "input");
    }
    const values = {
      url: identity.url,
      kind: identity.kind,
      title: meta.title,
      tagline: meta.tagline,
      description: meta.description,
      logoUrl: meta.logoUrl,
      ogImageUrl: meta.ogImageUrl,
      categoryId: category.id,
      city,
      moderation: { verdict: moderation.verdict, reasons: moderation.reasons, checks: moderation.checks, at: now.toISOString() },
      // Placeholder only: a pending listing has no owner yet. The first successful payer becomes owner (apply-payment.ts).
      ownerEmail: input.email,
      updatedAt: now,
    };
    if (listing) {
      [listing] = await db.update(listings).set(values).where(eq(listings.id, listing.id)).returning();
    } else {
      const slug = await uniqueSlug(db, slugForKey(identity.key));
      const inserted = await db
        .insert(listings)
        .values({ tenantId, identityKey: identity.key, slug, status: "pending", ...values })
        .onConflictDoNothing({ target: [listings.tenantId, listings.identityKey] })
        .returning();
      // Lost a race with someone claiming the same identity: use theirs.
      [listing] = inserted.length
        ? inserted
        : await db.select().from(listings).where(and(eq(listings.tenantId, tenantId), eq(listings.identityKey, identity.key)));
    }
  }

  const amountMinor = unitsToMinor(check.chargeUnits, region);
  let kind: "new" | "raise" | "retake" = check.kind;
  if (input.retakeToken && deps.retakeSecret && check.kind === "raise") {
    const v = verifyLink(input.retakeToken, "retake", deps.retakeSecret, now.getTime());
    if (v.ok && v.payload.l === listing.id) kind = "retake";
  }
  const [payment] = await db
    .insert(payments)
    .values({
      tenantId,
      listingId: listing.id,
      region: input.region,
      provider: deps.provider.name,
      amountMinor,
      currency: region.currency,
      kind,
      status: "created",
      email: input.email,
      termsAcceptedAt: now,
      intent: {
        newTotalUnits: check.newTotalUnits,
        previewRanks: Object.fromEntries(preview.boards.map((b) => [b.boardKey, b.rankAfter])),
      },
      ipHash: deps.ipHash ?? null,
      uaHash: deps.uaHash ?? null,
      createdAt: now,
    })
    .returning({ id: payments.id });

  try {
    const session = await deps.provider.createCheckout({
      paymentId: payment.id,
      region: input.region,
      amountMinor,
      currency: region.currency,
      email: input.email,
      productName: `${region.name} board rank — ${identity.display}`,
      returnUrl: `${deps.appUrl}/success?pid=${payment.id}`,
    });
    if (!deps.provider.isAllowedCheckoutUrl(session.url)) throw new Error("checkout URL not allowed");
    await db.update(payments).set({ providerCheckoutId: session.checkoutId }).where(eq(payments.id, payment.id));
    return { ok: true, paymentId: payment.id, checkoutUrl: session.url, listingSlug: listing.slug, chargeUnits: check.chargeUnits };
  } catch (err) {
    await db.update(payments).set({ status: "failed", intent: { error: (err as Error).message } }).where(eq(payments.id, payment.id));
    return fail("CHECKOUT_FAILED", "Couldn't start checkout. Please try again in a moment.");
  }
}

async function categorySlugOf(db: Db, categoryId: string | null | undefined): Promise<string | null> {
  if (!categoryId) return null;
  const [row] = await db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, categoryId));
  return row?.slug ?? null;
}

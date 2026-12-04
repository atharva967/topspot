import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { auditLog, bannedHosts, events, listingRegionTotals, listings, payments } from "@/db/schema";
import { startClaim, type StartClaimDeps, type StartClaimInput } from "@/server/claims/start-claim";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent, type ApplyResult } from "@/server/payments/apply-payment";
import { expireStalePayments } from "@/server/payments/expire";
import { FakeProvider } from "@/server/payments/fake";
import { WebhookVerificationError } from "@/server/payments/provider";
import { getPaymentStatus } from "@/server/payments/status";
import { getStandingsByKey } from "@/server/ranking/board-query";
import { previewClaim } from "@/server/ranking/preview";

const KEY = `whsec_${Buffer.from("integration-test-webhook-secret-0001").toString("base64")}`;
const APP = "http://localhost:3000";
const provider = new FakeProvider(KEY, APP);

let h: DbHandle;
let tenantId: string;
let clock = new Date("2026-12-01T06:00:00Z"); // 11:30 IST on 1 Dec
const tick = (minutes = 1) => (clock = new Date(clock.getTime() + minutes * 60_000));

const metaFor = (overrides: Partial<ListingMetadata> = {}) => async (identity: { display: string }): Promise<ListingMetadata> => ({
  title: identity.display,
  tagline: "A great product",
  description: "A great product for Indian SMBs",
  logoUrl: null,
  ogImageUrl: null,
  textSample: "",
  ...overrides,
});

function deps(over: Partial<StartClaimDeps> = {}): StartClaimDeps {
  return { db: h.db, provider, appUrl: APP, fetchMetadata: metaFor(), now: () => clock, ...over };
}

const base = { region: "in", categorySlug: "saas", email: "Founder@Acme.in", termsAccepted: true } as const;
async function claim(input: Partial<StartClaimInput> & { input: string; amountUnits: number }, d = deps()) {
  return startClaim(d, { ...base, ...input });
}

async function deliver(type: string, data: Record<string, unknown>, eventId?: string): Promise<ApplyResult> {
  const signed = provider.signEvent(type, data, eventId);
  const event = provider.parseWebhook(signed.body, signed.headers);
  return applyProviderEvent({ db: h.db, ledgerSecret: "test", now: () => clock }, "fake", event);
}

async function pay(paymentId: string, opts: { eventId?: string; total?: number; currency?: string } = {}) {
  const [p] = await h.db.select().from(payments).where(eq(payments.id, paymentId));
  return deliver(
    "payment.succeeded",
    {
      payment_id: `pay_${paymentId.slice(0, 8)}`,
      checkout_session_id: p.providerCheckoutId,
      total_amount: opts.total ?? p.amountMinor,
      currency: opts.currency ?? p.currency,
      metadata: { paymentId },
    },
    opts.eventId,
  );
}

async function claimAndPay(input: Parameters<typeof claim>[0]) {
  const r = await claim(input);
  if (!r.ok) throw new Error(`${input.input}: ${r.message}`);
  const applied = await pay(r.paymentId);
  return { ...r, applied };
}

const ranks = async (key: string) => {
  const s = await getStandingsByKey(h.db, tenantId, key);
  const slugs = await h.db.select({ id: listings.id, slug: listings.slug }).from(listings);
  const bySlug = new Map(slugs.map((x) => [x.id, x.slug]));
  return s.map((r) => `${r.rank}:${bySlug.get(r.listingId)}:${r.totalMinor / 100}`);
};

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  ({ tenantId } = await seedReferenceData(h.db));
});
afterAll(() => h.close());

describe("claim → checkout → webhook → rank", () => {
  it("a new India listing goes live only after the webhook", async () => {
    const r = await claim({ input: "https://www.acme.in/?utm_source=x", amountUnits: 499, city: "jaipur" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.checkoutUrl).toBe(`${APP}/dev/checkout?pid=${r.paymentId}`);
    expect(r.chargeUnits).toBe(499);

    const [l] = await h.db.select().from(listings).where(eq(listings.identityKey, "web:acme.in"));
    expect(l).toMatchObject({ status: "pending", slug: "acme-in", ownerEmail: "founder@acme.in", city: "jaipur" });
    expect(await ranks("in:all")).toEqual([]);

    tick();
    const applied = await pay(r.paymentId);
    expect(applied).toMatchObject({ status: "applied", action: "succeeded" });
    expect(await ranks("in:all")).toEqual(["1:acme-in:499"]);
    expect(await ranks("in:today:2026-12-01")).toEqual(["1:acme-in:499"]);
    expect(await ranks("in:cat:saas:all")).toEqual(["1:acme-in:499"]);
    expect(await ranks("in:city:jaipur:all")).toEqual(["1:acme-in:499"]);
    expect(await ranks("global:all")).toEqual([]);

    const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
    expect(p.status).toBe("succeeded");
    expect(p.ledgerRef).toMatch(/^[0-9a-f]{12}$/);
    const evs = await h.db.select().from(events).where(eq(events.listingId, l.id));
    expect(evs.map((e) => e.type)).toContain("new_listing");
    expect(evs.filter((e) => e.type === "took_first").map((e) => e.boardKey).sort()).toEqual([
      "in:all",
      "in:cat:saas:all",
      "in:cat:saas:today:2026-12-01",
      "in:city:jaipur:all",
      "in:city:jaipur:today:2026-12-01",
      "in:today:2026-12-01",
    ]);

    const status = await getPaymentStatus(h.db, r.paymentId);
    expect(status).toMatchObject({ status: "succeeded" });
  });

  it("is idempotent: same delivery twice, and a second delivery for the same payment", async () => {
    const r = await claimAndPay({ input: "beta.in", amountUnits: 300 });
    tick();
    const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
    expect(await pay(p.id, { eventId: "evt_dup_1" })).toMatchObject({ status: "ignored" });
    expect(await pay(p.id, { eventId: "evt_dup_1" })).toEqual({ status: "duplicate" });
    const [t] = await h.db.select().from(listingRegionTotals).where(eq(listingRegionTotals.listingId, p.listingId));
    expect(t.totalMinor).toBe(30_000);
  });

  it("outbidding #1 moves ranks and records took/lost events", async () => {
    tick();
    const preview = await previewClaim(h.db, {
      tenantId,
      region: "in",
      listingId: null,
      currentTotalMinor: 0,
      newTotalUnits: 700,
      categorySlug: "saas",
      city: null,
      now: clock,
    });
    expect(preview.boards[0]).toMatchObject({ boardKey: "in:all", rankAfter: 1, topUnits: 499, totalToTakeFirstUnits: 699 });

    const zeta = await claimAndPay({ input: "@ZetaHQ", amountUnits: 700 });
    expect(zeta.listingSlug).toBe("x-zetahq");
    expect(await ranks("in:all")).toEqual(["1:x-zetahq:700", "2:acme-in:499", "3:beta-in:300"]);
    const lost = await h.db.select().from(events).where(and(eq(events.type, "lost_first"), eq(events.boardKey, "in:all")));
    expect(lost).toHaveLength(1);
    if (zeta.applied.status !== "applied") throw new Error("not applied");
    const all = zeta.applied.boards.find((b) => b.boardKey === "in:all")!;
    expect(all.changes.map((c) => [c.before, c.after])).toEqual([
      [null, 1],
      [1, 2],
      [2, 3],
    ]);
  });

  it("raising pays only the difference", async () => {
    tick();
    const r = await claimAndPay({ input: "acme.in", amountUnits: 1000 });
    expect(r.chargeUnits).toBe(501);
    const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
    expect(p).toMatchObject({ kind: "raise", amountMinor: 50_100 });
    expect(await ranks("in:all")).toEqual(["1:acme-in:1000", "2:x-zetahq:700", "3:beta-in:300"]);
    const [t] = await h.db.select().from(listingRegionTotals).where(eq(listingRegionTotals.listingId, p.listingId));
    expect(t).toMatchObject({ totalMinor: 100_000, timesRaised: 1, firstPlaceCount: 2 });
  });

  it("validates amounts, email, terms and category", async () => {
    expect(await claim({ input: "acme.in", amountUnits: 1020 })).toMatchObject({ ok: false, code: "INVALID_AMOUNT" });
    expect(await claim({ input: "newco.in", amountUnits: 100 })).toMatchObject({
      ok: false,
      code: "INVALID_AMOUNT",
      message: "The minimum for a new listing is ₹199.",
    });
    expect(await claim({ input: "newco.in", amountUnits: 199.5 })).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    expect(await claim({ input: "newco.in", amountUnits: 500, email: "nope" })).toMatchObject({ ok: false, field: "email" });
    expect(await startClaim(deps(), { ...base, input: "newco.in", amountUnits: 500, termsAccepted: false })).toMatchObject({
      ok: false,
      field: "termsAccepted",
    });
    expect(await claim({ input: "newco.in", amountUnits: 500, categorySlug: "nope" })).toMatchObject({ ok: false, code: "UNKNOWN_CATEGORY" });
  });

  it("blocks chat links, adult content and banned hosts before checkout", async () => {
    expect(await claim({ input: "https://t.me/mygroup", amountUnits: 500 })).toMatchObject({ ok: false, code: "INVALID_LISTING" });
    expect(
      await claim({ input: "spicy.example.in", amountUnits: 500 }, deps({ fetchMetadata: metaFor({ title: "Hot XXX videos" }) })),
    ).toMatchObject({ ok: false, code: "REJECTED_CONTENT" });
    await h.db.insert(bannedHosts).values({ host: "scam.in", reason: "test" });
    const before = await h.db.$count(payments);
    expect(await claim({ input: "app.scam.in", amountUnits: 500 })).toMatchObject({ ok: false, code: "REJECTED_CONTENT" });
    expect(await h.db.$count(payments)).toBe(before); // no payment row for rejected content
  });

  it("ties go to whoever reached the amount first", async () => {
    tick();
    await claimAndPay({ input: "tie-one.in", amountUnits: 250 });
    tick();
    await claimAndPay({ input: "tie-two.in", amountUnits: 250 });
    const all = await ranks("in:all");
    expect(all).toContain("4:tie-one-in:250");
    expect(all).toContain("5:tie-two-in:250");
  });

  it("Today resets at IST midnight; all-time keeps everything; Global is separate", async () => {
    clock = new Date("2026-12-01T18:45:00Z"); // 00:15 IST on 2 Dec, still 1 Dec in UTC
    await claimAndPay({ input: "beta.in", amountUnits: 350 }); // +₹50 raise
    expect(await ranks("in:today:2026-12-02")).toEqual(["1:beta-in:50"]);
    expect(await ranks("in:all")).toContain("3:beta-in:350");

    const g = await claimAndPay({ input: "acme.in", amountUnits: 5, region: "global" });
    expect(g.chargeUnits).toBe(5); // first time on Global → full amount, independent of the India total
    expect(await ranks("global:all")).toEqual(["1:acme-in:5"]);
    expect(await ranks("global:today:2026-12-01")).toEqual(["1:acme-in:5"]);
  });
});

describe("webhook safety", () => {
  it("rejects bad signatures and tampered bodies", () => {
    const signed = provider.signEvent("payment.succeeded", { payment_id: "x" });
    expect(() => provider.parseWebhook(signed.body.replace('"x"', '"y"'), signed.headers)).toThrow(WebhookVerificationError);
    const other = new FakeProvider(`whsec_${Buffer.from("another-secret-another-secret-12").toString("base64")}`, APP);
    expect(() => other.parseWebhook(signed.body, signed.headers)).toThrow(WebhookVerificationError);
    expect(() => provider.parseWebhook(signed.body, new Headers())).toThrow(WebhookVerificationError);
  });

  it("flags amount/currency mismatches instead of ranking them", async () => {
    tick();
    const r = await claim({ input: "mismatch.in", amountUnits: 900 });
    if (!r.ok) throw new Error(r.message);
    expect(await pay(r.paymentId, { currency: "USD" })).toMatchObject({ status: "flagged" });
    expect(await pay(r.paymentId, { total: 100 })).toMatchObject({ status: "flagged" });
    const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
    expect(p.status).toBe("created");
    expect(await h.db.$count(auditLog)).toBeGreaterThanOrEqual(2);
    // tax-inclusive totals above our amount are fine (e.g. 18% GST added by the merchant of record)
    expect(await pay(r.paymentId, { total: 90_000 + 16_200 })).toMatchObject({ status: "applied" });
  });

  it("a failed payment that later succeeds still counts (money was taken)", async () => {
    tick();
    const r = await claim({ input: "flaky.in", amountUnits: 400 });
    if (!r.ok) throw new Error(r.message);
    expect(await deliver("payment.failed", { payment_id: "pf", metadata: { paymentId: r.paymentId } })).toMatchObject({ action: "failed" });
    expect(await pay(r.paymentId)).toMatchObject({ status: "applied", action: "succeeded" });
  });
});

describe("refunds and disputes", () => {
  it("refund removes the money and re-ranks", async () => {
    const [zetaPay] = await h.db.select().from(payments).innerJoin(listings, eq(listings.id, payments.listingId)).where(eq(listings.slug, "x-zetahq"));
    tick();
    const res = await deliver("refund.succeeded", { payment_id: zetaPay.payments.providerPaymentId, refund_id: "rf_1" });
    expect(res).toMatchObject({ status: "applied", action: "refunded" });
    expect((await ranks("in:all")).some((r) => r.includes("x-zetahq"))).toBe(false);
    expect(await deliver("refund.succeeded", { payment_id: zetaPay.payments.providerPaymentId, refund_id: "rf_1b" })).toMatchObject({
      status: "ignored",
    });
  });

  it("dispute hides the listing and removes money; winning restores both", async () => {
    const [b] = await h.db.select().from(listings).where(eq(listings.slug, "acme-in"));
    const [firstPay] = await h.db
      .select()
      .from(payments)
      .where(and(eq(payments.listingId, b.id), eq(payments.kind, "new"), eq(payments.region, "in")));
    tick();
    expect(await deliver("dispute.opened", { payment_id: firstPay.providerPaymentId, dispute_id: "dp_1" })).toMatchObject({
      action: "dispute_opened",
    });
    let [l] = await h.db.select().from(listings).where(eq(listings.id, b.id));
    expect(l.status).toBe("hidden");
    expect((await ranks("in:all")).some((r) => r.includes("acme-in"))).toBe(false);
    expect(await claim({ input: "acme.in", amountUnits: 5000 })).toMatchObject({ ok: false, code: "LISTING_UNAVAILABLE" });

    tick();
    expect(await deliver("dispute.won", { payment_id: firstPay.providerPaymentId, dispute_id: "dp_1" })).toMatchObject({ action: "dispute_won" });
    [l] = await h.db.select().from(listings).where(eq(listings.id, b.id));
    expect(l.status).toBe("live");
    expect((await ranks("in:all"))[0]).toBe("1:acme-in:1000");
  });
});

describe("expiry job", () => {
  it("expires stale checkouts but never deletes payment records (append-only)", async () => {
    const r = await claim({ input: "abandoned.in", amountUnits: 300 });
    if (!r.ok) throw new Error(r.message);
    const later = new Date(clock.getTime() + 3 * 3600_000);
    expect(await expireStalePayments(h.db, later)).toMatchObject({ expiredPayments: 1, deletedListings: 0 });
    const muchLater = new Date(clock.getTime() + 8 * 24 * 3600_000);
    await expireStalePayments(h.db, muchLater);
    // The listing keeps its expired checkout row, so a late payment on it can still be matched and credited.
    expect(await h.db.select().from(listings).where(eq(listings.identityKey, "web:abandoned.in"))).toHaveLength(1);
    expect(await h.db.select().from(payments).where(eq(payments.id, r.paymentId))).toMatchObject([{ status: "expired" }]);
    expect(await h.db.select().from(listings).where(eq(listings.slug, "acme-in"))).toHaveLength(1); // live listings untouched
  });
});

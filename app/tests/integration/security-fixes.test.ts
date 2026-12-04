/**
 * Regression tests for the security audit fixes (issues 1–8, .data/security-audit/topspot/run-1/REPORT.md).
 * Each test shows the attack/failure from the audit and asserts the fixed behaviour.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { auditLog, emailLog, listingRegionTotals, listings, payments } from "@/db/schema";
import { deleteMyAccount } from "@/server/account/privacy";
import { beginTotpSetup, MAX_2FA_FAILURES, parseAdminEmails, submitTotpCode } from "@/server/admin/access";
import { banHost, getModerationQueue, hideListing, type ModerationDeps } from "@/server/admin/moderation";
import { consumeMagicLink, getSessionUser, requestMagicLink } from "@/server/auth/magic-link";
import { totpCode, totpStep } from "@/server/auth/totp";
import { startClaim } from "@/server/claims/start-claim";
import type { RegionCode } from "@/server/config/regions";
import { accessFor } from "@/server/dashboard/view";
import { devTransport } from "@/server/email/send";
import { parseListingInput } from "@/server/listings/identity";
import type { ListingMetadata } from "@/server/listings/metadata";
import { hostChain } from "@/server/listings/moderation";
import { applyProviderEvent, type ApplyResult } from "@/server/payments/apply-payment";
import { expireStalePayments } from "@/server/payments/expire";
import { FakeProvider } from "@/server/payments/fake";

const APP = "http://localhost:3000";
const TOTP_KEY = "security-fixes-totp-key";
const provider = new FakeProvider(`whsec_${Buffer.from("security-fixes-test-secret-0001").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
let tenantId: string;
let clock = new Date("2026-12-10T06:00:00Z");
const tick = (minutes = 1) => (clock = new Date(clock.getTime() + minutes * 60_000));
const HOUR = 60;
const DAY = 24 * HOUR;

async function deliver(type: string, data: Record<string, unknown>): Promise<ApplyResult> {
  const s = provider.signEvent(type, data);
  return applyProviderEvent({ db: h.db, ledgerSecret: "ledger-test", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
}

async function claim(input: string, email = "maker@example.com", region: RegionCode = "in", amountUnits = 500) {
  const r = await startClaim({ db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock }, { input, region, amountUnits, categorySlug: "saas", email, termsAccepted: true });
  if (!r.ok) throw new Error(`${input}: ${r.message}`);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  return p;
}

/** A real provider success for this payment row (same checkout session we created). */
function paySucceeded(p: typeof payments.$inferSelect, over: Record<string, unknown> = {}) {
  return deliver("payment.succeeded", {
    payment_id: `pay_${p.id.slice(0, 8)}`,
    checkout_session_id: p.providerCheckoutId,
    total_amount: p.amountMinor,
    currency: p.currency,
    metadata: { paymentId: p.id },
    ...over,
  });
}

const listingOf = async (id: string) => (await h.db.select().from(listings).where(eq(listings.id, id)))[0];
const auditActions = async (action: string) => h.db.select().from(auditLog).where(eq(auditLog.action, action));

const modDeps = (): ModerationDeps => ({ db: h.db, provider: { refund: async () => {} }, email: devTransport(), appUrl: APP, now: () => clock });

async function login(email: string) {
  await requestMagicLink({ db: h.db, email: devTransport(), appUrl: APP, now: () => clock }, { email, next: "/admin" });
  const [m] = await h.db.select().from(emailLog).where(eq(emailLog.to, email)).orderBy(desc(emailLog.id)).limit(1);
  const token = new URL(m.text.match(/(http\S+\/auth\/verify\?t=\S+)/)![1]).searchParams.get("t")!;
  const r = await consumeMagicLink(h.db, token, { now: clock });
  if (!r.ok) throw new Error("login failed");
  return (await getSessionUser(h.db, r.sessionToken, clock))!;
}

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  ({ tenantId } = await seedReferenceData(h.db));
});
afterAll(() => h.close());

describe("1. expiry job never deletes payment records", () => {
  it("a late payment on an old, re-claimed listing is still credited", async () => {
    const first = await claim("late-payer.in");
    tick(3 * HOUR);
    expect(await expireStalePayments(h.db, clock)).toMatchObject({ expiredPayments: 1 });

    tick(8 * DAY);
    const second = await claim("late-payer.in"); // re-claim of the same (still pending) listing
    tick(3 * HOUR);
    // Before the fix this run expired the new checkout AND hard-deleted it with the listing.
    expect(await expireStalePayments(h.db, clock)).toMatchObject({ expiredPayments: 1, deletedListings: 0 });
    expect(await h.db.select().from(payments).where(eq(payments.listingId, first.listingId))).toHaveLength(2);

    const res = await paySucceeded(second);
    expect(res).toMatchObject({ status: "applied", action: "succeeded" });
    expect(await listingOf(second.listingId)).toMatchObject({ status: "live" });
  });

  it("only deletes pending listings that never got a payment row", async () => {
    const [orphan] = await h.db
      .insert(listings)
      .values({ tenantId, identityKey: "web:orphan.in", kind: "web", url: "https://orphan.in", slug: "orphan-in", title: "orphan.in", ownerEmail: "x@example.com", updatedAt: clock })
      .returning();
    tick(8 * DAY);
    const r = await expireStalePayments(h.db, clock);
    expect(r.deletedListings).toBe(1);
    expect(await h.db.select().from(listings).where(eq(listings.id, orphan.id))).toHaveLength(0);
  });

  it("a verified success that matches no payment is recorded for an admin, not dropped", async () => {
    const res = await deliver("payment.succeeded", { payment_id: "pay_unknown", checkout_session_id: "cs_unknown", total_amount: 50_000, currency: "INR", metadata: {} });
    expect(res).toMatchObject({ status: "flagged" });
    const rows = await auditActions("payment_unmatched");
    expect(rows.map((r) => r.target)).toContain("pay_unknown");
  });
});

describe("2. owner is the first person who pays, not the first who typed the site", () => {
  it("a squatter who abandons checkout gets no ownership", async () => {
    await claim("squat-target.in", "squatter@example.com"); // never paid
    expect(await accessFor(h.db, "squatter@example.com", (await claim("squat-target.in", "maker@squat-target.in")).listingId)).toBeNull();
    const makerPayment = (await h.db.select().from(payments).where(eq(payments.email, "maker@squat-target.in")))[0];
    await paySucceeded(makerPayment);

    const l = await listingOf(makerPayment.listingId);
    expect(l).toMatchObject({ status: "live", ownerEmail: "maker@squat-target.in" });
    expect(await accessFor(h.db, "maker@squat-target.in", l.id)).toBe("owner");
    expect(await accessFor(h.db, "squatter@example.com", l.id)).toBeNull();
  });
});

describe("3. a payment only counts if it came from the checkout we created", () => {
  it("a success from another checkout (or none) carrying our bid id is flagged, not credited", async () => {
    const p = await claim("checkout-bound.in");
    expect(await paySucceeded(p, { checkout_session_id: "cs_someone_elses_link" })).toMatchObject({ status: "flagged" });
    expect(await paySucceeded(p, { checkout_session_id: null })).toMatchObject({ status: "flagged" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "pending" });
    expect(await h.db.select().from(listingRegionTotals).where(eq(listingRegionTotals.listingId, p.listingId))).toHaveLength(0);
    expect((await auditActions("payment_checkout_mismatch")).length).toBeGreaterThanOrEqual(2);

    expect(await paySucceeded(p)).toMatchObject({ status: "applied" }); // the real one still works
  });
});

describe("4. ADMIN_EMAILS admins can't wipe their 2FA by deleting their account", () => {
  it("refuses self-delete for allowlisted admins and anyone with an authenticator", async () => {
    const email = "allowlisted@topspot.example";
    const admins = parseAdminEmails(email);
    const u = await login(email);
    const setup = await beginTotpSetup(h.db, u, TOTP_KEY);
    if ("error" in setup) throw new Error(setup.error);
    expect(await submitTotpCode(h.db, u, totpCode(setup.secret, totpStep(clock.getTime())), { key: TOTP_KEY, adminEmails: admins, setup: true, now: clock })).toEqual({ ok: true });

    expect(await deleteMyAccount(h.db, email, "DELETE", clock, admins)).toMatchObject({ ok: false, message: expect.stringContaining("Admin") });
    // Even if the allowlist isn't passed, an account with an authenticator can't self-delete.
    expect(await deleteMyAccount(h.db, email, "DELETE", clock)).toMatchObject({ ok: false });
    // And an allowlisted email without 2FA yet is refused too.
    await login("new-admin@topspot.example");
    expect(await deleteMyAccount(h.db, "new-admin@topspot.example", "DELETE", clock, parseAdminEmails("new-admin@topspot.example"))).toMatchObject({ ok: false });
  });
});

describe("5. 2FA lockout can't be beaten with parallel guesses", () => {
  it("records at most 5 failures even when 12 wrong codes arrive at once", async () => {
    const email = "racer@topspot.example";
    const admins = parseAdminEmails(email);
    tick(30);
    const u = await login(email);
    const setup = await beginTotpSetup(h.db, u, TOTP_KEY);
    if ("error" in setup) throw new Error(setup.error);
    await submitTotpCode(h.db, u, totpCode(setup.secret, totpStep(clock.getTime())), { key: TOTP_KEY, adminEmails: admins, setup: true, now: clock });

    tick(1);
    const results = await Promise.all(Array.from({ length: 12 }, () => submitTotpCode(h.db, u, "000001", { key: TOTP_KEY, adminEmails: admins, now: clock })));
    const fails = await h.db.select().from(auditLog).where(and(eq(auditLog.actor, email), eq(auditLog.action, "admin_2fa_failed")));
    expect(fails).toHaveLength(MAX_2FA_FAILURES);
    expect(results.filter((r) => !r.ok && r.reason === "locked").length).toBeGreaterThanOrEqual(12 - MAX_2FA_FAILURES);
  });
});

describe("6. a won dispute doesn't undo an admin hide", () => {
  it("admin hide, then dispute opened and won: stays hidden", async () => {
    const p = await claim("hidden-by-admin.in");
    await paySucceeded(p);
    expect(await hideListing(modDeps(), "admin@topspot.example", p.listingId, "Scam link reported by users")).toMatchObject({ ok: true });
    await deliver("dispute.opened", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_a" });
    await deliver("dispute.won", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_a" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "hidden", hiddenReason: "admin" });
  });

  it("dispute first, then admin hide (now allowed), then dispute won: stays hidden", async () => {
    const p = await claim("dispute-first.in");
    await paySucceeded(p);
    await deliver("dispute.opened", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_b" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "hidden", hiddenReason: "dispute" });
    expect(await hideListing(modDeps(), "admin@topspot.example", p.listingId, "Malware reported by users")).toMatchObject({ ok: true });
    await deliver("dispute.won", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_b" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "hidden", hiddenReason: "admin" });
  });

  it("a listing hidden only by the dispute still comes back when it's won", async () => {
    const p = await claim("honest-dispute.in");
    await paySucceeded(p);
    await deliver("dispute.opened", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_c" });
    await deliver("dispute.won", { payment_id: `pay_${p.id.slice(0, 8)}`, dispute_id: "dp_c" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "live", hiddenReason: null });
  });
});

describe("7. a checkout opened before a ban can't put the banned site live", () => {
  it("payment after the ban: recorded, but the listing is held for an admin", async () => {
    const p = await claim("banned-later.in");
    expect(await banHost(modDeps(), "admin@topspot.example", "banned-later.in", "Phishing site reported")).toMatchObject({ ok: true });
    const res = await paySucceeded(p);
    expect(res).toMatchObject({ status: "flagged" });
    expect(await listingOf(p.listingId)).toMatchObject({ status: "hidden", hiddenReason: "admin" });
    expect((await h.db.select().from(payments).where(eq(payments.id, p.id)))[0].status).toBe("succeeded"); // real money stays on record
    expect((await auditActions("payment_on_banned_host")).map((r) => r.target)).toContain(p.id);
    expect((await getModerationQueue(h.db, tenantId)).map((q) => q.id)).toContain(p.listingId);
  });
});

describe("8. trailing dots can't dodge bans", () => {
  it("normalizes 'site.com..' to 'site.com' everywhere", async () => {
    const parsed = parseListingInput("scam-site.in..");
    expect(parsed.ok && parsed.identity.key).toBe("web:scam-site.in");
    expect(parsed.ok && parsed.identity.url).toBe("https://scam-site.in");
    expect(hostChain("https://app.scam-site.in./")).toEqual(["app.scam-site.in", "scam-site.in"]);
    expect(parseListingInput("bit.ly..").ok).toBe(false); // shortener block still applies

    await banHost(modDeps(), "admin@topspot.example", "scam-site.in", "Known scam domain");
    const r = await startClaim(
      { db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock },
      { input: "app.scam-site.in..", region: "in", amountUnits: 500, categorySlug: "saas", email: "x@example.com", termsAccepted: true },
    );
    expect(r).toMatchObject({ ok: false, code: "REJECTED_CONTENT" });
  });
});

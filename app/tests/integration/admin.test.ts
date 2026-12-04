/** Step 7: admin access (2FA), region rules, reports + moderation queue, payments, settings. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { auditLog, emailLog, events, listings, payments, regionSettings, reports, sessions } from "@/db/schema";
import { adminState, beginTotpSetup, grantAdmin, MAX_2FA_FAILURES, parseAdminEmails, submitTotpCode } from "@/server/admin/access";
import {
  approveListing,
  banHost,
  createReport,
  getModerationQueue,
  hideListing,
  rejectListing,
  restoreListing,
  unbanHost,
  type ModerationDeps,
} from "@/server/admin/moderation";
import { getAdminOverview, refundPayment, searchPayments } from "@/server/admin/payments";
import { adminEditListing, getAuditLog, listCategoriesWithCounts, saveCategory, saveRegionRules, searchListings } from "@/server/admin/settings";
import { consumeMagicLink, getSessionUser, requestMagicLink } from "@/server/auth/magic-link";
import { totpCode, totpStep } from "@/server/auth/totp";
import { getBoardView } from "@/server/boards/view";
import { startClaim } from "@/server/claims/start-claim";
import { getRegionRules, invalidateRegionRules } from "@/server/config/region-rules";
import type { RegionCode } from "@/server/config/regions";
import { devTransport } from "@/server/email/send";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";
import { getDefaultTenantId } from "@/server/tenant";

const APP = "http://localhost:3000";
const KEY = "test-totp-key";
const provider = new FakeProvider(`whsec_${Buffer.from("admin-step7-test-secret-0000001").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
let tenantId: string;
let clock = new Date("2026-12-05T06:00:00Z");
const tick = (s = 60) => (clock = new Date(clock.getTime() + s * 1000));

async function deliver(type: string, data: Record<string, unknown>) {
  const s = provider.signEvent(type, data);
  return applyProviderEvent({ db: h.db, ledgerSecret: "ledger-test", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
}

const claimDeps = () => ({ db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock });

async function pay(input: string, region: RegionCode, amountUnits: number, email = "maker@example.com") {
  const r = await startClaim(claimDeps(), { input, region, amountUnits, categorySlug: "saas", email, termsAccepted: true });
  if (!r.ok) throw new Error(r.message);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  await deliver("payment.succeeded", { payment_id: `pay_${p.id.slice(0, 8)}`, checkout_session_id: p.providerCheckoutId, total_amount: p.amountMinor, currency: region === "in" ? "INR" : "USD", metadata: { paymentId: p.id } });
  const [l] = await h.db.select().from(listings).where(eq(listings.id, p.listingId));
  return { listingId: l.id, slug: l.slug, paymentId: p.id, providerPaymentId: `pay_${p.id.slice(0, 8)}` };
}

const refunds: string[] = [];
const modDeps = (): ModerationDeps => ({
  db: h.db,
  provider: { refund: async (id: string) => void refunds.push(id) },
  email: devTransport(),
  appUrl: APP,
  now: () => clock,
});

async function login(email: string) {
  await requestMagicLink({ db: h.db, email: devTransport(), appUrl: APP, now: () => clock }, { email, next: "/admin" });
  const [m] = await h.db.select().from(emailLog).where(eq(emailLog.to, email)).orderBy(desc(emailLog.id)).limit(1);
  const token = new URL(m.text.match(/(http\S+\/auth\/verify\?t=\S+)/)![1]).searchParams.get("t")!;
  const r = await consumeMagicLink(h.db, token, { now: clock });
  if (!r.ok) throw new Error("login failed");
  expect(r.next).toBe("/admin");
  return r.sessionToken;
}

let acme: Awaited<ReturnType<typeof pay>>;
let shady: Awaited<ReturnType<typeof pay>>;
let other: Awaited<ReturnType<typeof pay>>;

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  await seedReferenceData(h.db);
  tenantId = await getDefaultTenantId(h.db);
  acme = await pay("acme.in", "in", 1000, "owner@acme.in");
  tick();
  shady = await pay("deals.shady-site.com", "in", 2000, "boss@shady-site.com");
  tick();
  other = await pay("other.dev", "global", 50);
  tick();
});
afterAll(() => h.close());

describe("admin access + 2FA", () => {
  const admins = parseAdminEmails("Admin@TopSpot.example, ops@topspot.example");

  it("only admins get in, and must set up 2FA first", async () => {
    const owner = (await getSessionUser(h.db, await login("owner@acme.in"), clock))!;
    expect(adminState(owner, admins, clock)).toBe("not_admin");
    const token = await login("admin@topspot.example");
    const admin = (await getSessionUser(h.db, token, clock))!;
    expect(adminState(admin, admins, clock)).toBe("needs_setup");
    expect(await submitTotpCode(h.db, owner, "123456", { key: KEY, adminEmails: admins })).toEqual({ ok: false, reason: "not_admin" });
  });

  it("setup: shows a secret, a valid code enables 2FA and marks the session", async () => {
    const token = await login("ops@topspot.example");
    let u = (await getSessionUser(h.db, token, clock))!;
    const setup = await beginTotpSetup(h.db, u, KEY);
    if ("error" in setup) throw new Error(setup.error);
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\/TopSpot%3Aops%40topspot\.example\?secret=[A-Z2-7]{32}&issuer=TopSpot/);
    const again = await beginTotpSetup(h.db, u, KEY);
    expect("secret" in again && again.secret).toBe(setup.secret); // same pending secret until confirmed
    expect(await submitTotpCode(h.db, u, "000000", { key: KEY, adminEmails: admins, setup: true, now: clock })).toEqual({ ok: false, reason: "invalid" });
    const code = totpCode(setup.secret, totpStep(clock.getTime()));
    expect(await submitTotpCode(h.db, u, code, { key: KEY, adminEmails: admins, setup: true, now: clock })).toEqual({ ok: true });
    u = (await getSessionUser(h.db, token, clock))!;
    expect(u).toMatchObject({ totpEnabled: true });
    expect(adminState(u, admins, clock)).toBe("ok");
    expect(adminState(u, admins, new Date(clock.getTime() + 13 * 3_600_000))).toBe("needs_code");
    // The same code can't be used twice (replay), even on a fresh session.
    const token2 = await login("ops@topspot.example");
    const u2 = (await getSessionUser(h.db, token2, clock))!;
    expect(adminState(u2, admins, clock)).toBe("needs_code");
    expect(await submitTotpCode(h.db, u2, code, { key: KEY, adminEmails: admins, now: clock })).toEqual({ ok: false, reason: "invalid" });
    tick(30);
    const next = totpCode(setup.secret, totpStep(clock.getTime()));
    expect(await submitTotpCode(h.db, u2, next, { key: KEY, adminEmails: admins, now: clock })).toEqual({ ok: true });
    expect(await beginTotpSetup(h.db, u2, KEY)).toEqual({ error: "2FA is already set up." });
  });

  it("locks after too many wrong codes", async () => {
    const token = await login("ops@topspot.example");
    const u = (await getSessionUser(h.db, token, clock))!;
    for (let i = 0; i < MAX_2FA_FAILURES - 1; i++) expect(await submitTotpCode(h.db, u, "111111", { key: KEY, adminEmails: admins, now: clock })).toMatchObject({ ok: false });
    expect(await submitTotpCode(h.db, u, "111111", { key: KEY, adminEmails: admins, now: clock })).toEqual({ ok: false, reason: "locked" });
    const [s] = await h.db.select().from(sessions).where(eq(sessions.id, u.sessionId));
    expect(s.mfaAt).toBeNull();
    const fails = await h.db.select().from(auditLog).where(and(eq(auditLog.actor, "ops@topspot.example"), eq(auditLog.action, "admin_2fa_failed")));
    expect(fails.length).toBeGreaterThanOrEqual(MAX_2FA_FAILURES);
  });

  it("grantAdmin promotes a user by role", async () => {
    await grantAdmin(h.db, "Root@Example.com");
    const token = await login("root@example.com");
    expect((await getSessionUser(h.db, token, clock))!.role).toBe("admin");
  });
});

describe("live region rules", () => {
  it("validates and applies new prices immediately", async () => {
    expect(await saveRegionRules(h.db, "ops@topspot.example", "in", { minBidUnits: 500, raiseStepUnits: 50, takeFirstAbsUnits: 200, takeFirstPct: 0.05, maxBidUnits: 400 })).toMatchObject({
      ok: false,
      field: "maxBidUnits",
    });
    expect(await saveRegionRules(h.db, "ops@topspot.example", "in", { minBidUnits: "2.5", raiseStepUnits: 50, takeFirstAbsUnits: 200, takeFirstPct: 0.05, maxBidUnits: 9_999_999 })).toMatchObject({ ok: false });
    expect(await saveRegionRules(h.db, "ops@topspot.example", "in", { minBidUnits: 299, raiseStepUnits: 50, takeFirstAbsUnits: 200, takeFirstPct: 0.05, maxBidUnits: 9_999_999 })).toMatchObject({ ok: true });
    expect((await getRegionRules(h.db, "in")).minBidUnits).toBe(299);
    const r = await startClaim(claimDeps(), { input: "newbie.in", region: "in", amountUnits: 250, categorySlug: "saas", email: "n@newbie.in", termsAccepted: true });
    expect(r).toMatchObject({ ok: false });
    const board = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "region" }, window: { type: "all" } });
    expect(board.rows.at(-1)!.takeThisSpotUnits).toBeGreaterThanOrEqual(299);
    const [a] = await h.db.select().from(auditLog).where(eq(auditLog.action, "region_rules_saved")).orderBy(desc(auditLog.id)).limit(1);
    expect(a.data).toMatchObject({ changed: { minBidUnits: { from: 199, to: 299 } } });
  });

  it("a broken settings row falls back to the code defaults", async () => {
    await h.db.update(regionSettings).set({ settings: { minBidUnits: -5 } }).where(eq(regionSettings.region, "in"));
    invalidateRegionRules(h.db);
    expect((await getRegionRules(h.db, "in")).minBidUnits).toBe(199);
  });
});

describe("reports + moderation queue", () => {
  it("validates, de-duplicates and rate-limits reports", async () => {
    expect(await createReport(h.db, { slug: shady.slug, reason: "nope" }, { ipHash: "ip1" })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await createReport(h.db, { slug: "missing", reason: "scam" }, { ipHash: "ip1" })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await createReport(h.db, { slug: shady.slug, reason: "scam", details: "Takes money, ships nothing" }, { ipHash: "ip1", now: clock })).toEqual({ ok: true });
    expect(await createReport(h.db, { slug: shady.slug, reason: "scam" }, { ipHash: "ip1", now: clock })).toEqual({ ok: true }); // duplicate, not stored
    expect(await createReport(h.db, { slug: shady.slug, reason: "malware" }, { ipHash: "ip2", now: clock })).toEqual({ ok: true });
    expect(await h.db.select().from(reports).where(eq(reports.listingId, shady.listingId))).toHaveLength(2);
    // 5 reports in the last hour from one person → the 6th is refused.
    await h.db.insert(reports).values(Array.from({ length: 5 }, () => ({ listingId: other.listingId, reason: "other", reporterIpHash: "spamx", createdAt: clock, resolvedAt: clock })));
    const limited = await createReport(h.db, { slug: acme.slug, reason: "other" }, { ipHash: "spamx", now: clock });
    await h.db.delete(reports).where(eq(reports.reporterIpHash, "spamx"));
    expect(limited).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("queue = reported listings + unreviewed flagged listings, most reported first", async () => {
    await h.db.update(listings).set({ moderation: { verdict: "review", reasons: ["new domain"] } }).where(eq(listings.id, other.listingId));
    const q = await getModerationQueue(h.db, tenantId);
    expect(q.map((i) => i.slug)).toEqual([shady.slug, other.slug]);
    expect(q[0]).toMatchObject({ reports: { total: 2, byReason: { scam: 1, malware: 1 } }, ownerEmail: "boss@shady-site.com", totals: [{ region: "in", totalMinor: 200_000 }] });
    expect(q[1]).toMatchObject({ flagged: { verdict: "review", reasons: ["new domain"] }, reports: { total: 0 } });
  });

  it("approve clears the flag; hide takes it off the board and emails the owner; restore brings it back", async () => {
    expect(await approveListing(modDeps(), "ops@topspot.example", other.listingId)).toMatchObject({ ok: true });
    expect((await getModerationQueue(h.db, tenantId)).map((i) => i.slug)).toEqual([shady.slug]);

    expect(await hideListing(modDeps(), "ops@topspot.example", shady.listingId, "no")).toMatchObject({ ok: false });
    expect(await hideListing(modDeps(), "ops@topspot.example", shady.listingId, "Reported as a scam, checking")).toMatchObject({ ok: true });
    const board = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "region" }, window: { type: "all" } });
    expect(board.rows.map((r) => r.slug)).not.toContain(shady.slug);
    expect(await getModerationQueue(h.db, tenantId)).toEqual([]);
    const [mail] = await h.db.select().from(emailLog).where(and(eq(emailLog.to, "boss@shady-site.com"), eq(emailLog.kind, "moderation")));
    expect(mail.subject).toBe("deals.shady-site.com is hidden while we review it");
    expect((await h.db.select().from(events).where(and(eq(events.listingId, shady.listingId), eq(events.type, "moderation"))))).toHaveLength(1);
    expect((await h.db.select().from(reports).where(eq(reports.listingId, shady.listingId))).every((r) => r.resolution === "hidden")).toBe(true);

    expect(await restoreListing(modDeps(), "ops@topspot.example", shady.listingId)).toMatchObject({ ok: true });
    const back = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "region" }, window: { type: "all" } });
    expect(back.rows[0].slug).toBe(shady.slug); // same rank as before (₹2,000 is the most)
  });

  it("reject with refund asks the provider to refund every payment; totals drop on the webhook", async () => {
    refunds.length = 0;
    expect(await rejectListing(modDeps(), "ops@topspot.example", acme.listingId, "Removed in error by our checks", { refund: true })).toMatchObject({
      ok: true,
      message: expect.stringContaining("1 refund requested"),
    });
    expect(refunds).toEqual([acme.providerPaymentId]);
    const [l] = await h.db.select().from(listings).where(eq(listings.id, acme.listingId));
    expect(l.status).toBe("rejected");
    // Money is untouched until the provider confirms…
    const [p] = await h.db.select().from(payments).where(eq(payments.id, acme.paymentId));
    expect(p.status).toBe("succeeded");
    await deliver("refund.succeeded", { payment_id: acme.providerPaymentId, refund_id: "rf_admin_1" });
    const [p2] = await h.db.select().from(payments).where(eq(payments.id, acme.paymentId));
    expect(p2.status).toBe("refunded");
    expect(await rejectListing(modDeps(), "ops@topspot.example", acme.listingId, "again please", { refund: true })).toMatchObject({ ok: false });
  });

  it("banning a host hides its listings (subdomains too) and blocks new claims", async () => {
    expect(await banHost(modDeps(), "ops@topspot.example", "not a domain", "spam")).toMatchObject({ ok: false });
    const r = await banHost(modDeps(), "ops@topspot.example", "https://www.Shady-Site.com/path", "Confirmed scam");
    expect(r).toMatchObject({ ok: true, message: "shady-site.com is banned and 1 listing was hidden." });
    const [l] = await h.db.select().from(listings).where(eq(listings.id, shady.listingId));
    expect(l.status).toBe("hidden");
    const claim = await startClaim(claimDeps(), { input: "shop.shady-site.com", region: "in", amountUnits: 500, categorySlug: "saas", email: "x@y.com", termsAccepted: true });
    expect(claim).toMatchObject({ ok: false });
    expect(await unbanHost(h.db, "ops@topspot.example", "shady-site.com")).toMatchObject({ ok: true });
    expect(await unbanHost(h.db, "ops@topspot.example", "shady-site.com")).toMatchObject({ ok: false });
  });
});

describe("admin payments", () => {
  it("searches by email, listing, reference and status", async () => {
    expect((await searchPayments(h.db, tenantId, { q: "boss@shady" })).rows.map((r) => r.listing.slug)).toEqual([shady.slug]);
    expect((await searchPayments(h.db, tenantId, { q: "other" })).total).toBe(1);
    const [p] = await h.db.select().from(payments).where(eq(payments.id, other.paymentId));
    expect((await searchPayments(h.db, tenantId, { q: p.ledgerRef! })).rows[0].id).toBe(other.paymentId);
    expect((await searchPayments(h.db, tenantId, { status: "refunded" })).rows.map((r) => r.id)).toEqual([acme.paymentId]);
    expect((await searchPayments(h.db, tenantId, { q: "100%_" })).total).toBe(0);
  });

  it("refunds only succeeded payments, via the provider", async () => {
    refunds.length = 0;
    const deps = { db: h.db, provider: { refund: async (id: string) => void refunds.push(id) }, now: () => clock };
    expect(await refundPayment(deps, "ops@topspot.example", acme.paymentId, "duplicate")).toMatchObject({ ok: false });
    expect(await refundPayment(deps, "ops@topspot.example", other.paymentId, "")).toMatchObject({ ok: false });
    expect(await refundPayment(deps, "ops@topspot.example", other.paymentId, "Customer asked within 24h")).toMatchObject({ ok: true });
    expect(refunds).toEqual([other.providerPaymentId]);
    const failing = { ...deps, provider: { refund: async () => Promise.reject(new Error("provider down")) } };
    expect(await refundPayment(failing, "ops@topspot.example", other.paymentId, "retry")).toMatchObject({ ok: false });
  });

  it("overview tiles", async () => {
    await h.db.insert(reports).values({ listingId: other.listingId, reason: "broken", reporterIpHash: "ip9" });
    const o = await getAdminOverview(h.db, tenantId, clock);
    expect(o.money.find((m) => m.region === "in")).toMatchObject({ raisedUnits: 2000 });
    expect(o).toMatchObject({ openReports: 1, flaggedUnreviewed: 0, disputesOpen: 0 });
  });
});

describe("settings + listings + audit", () => {
  it("adds and edits categories", async () => {
    expect(await saveCategory(h.db, "ops@topspot.example", tenantId, { slug: "Bad Slug", name: "X" })).toMatchObject({ ok: false });
    expect(await saveCategory(h.db, "ops@topspot.example", tenantId, { slug: "climate", name: "Climate tech", emoji: "🌱", sort: 30 })).toMatchObject({ ok: true });
    expect(await saveCategory(h.db, "ops@topspot.example", tenantId, { slug: "climate", name: "Climate", emoji: "🌍", sort: 31 })).toMatchObject({ ok: true, message: "Climate saved." });
    const cats = await listCategoriesWithCounts(h.db, tenantId);
    expect(cats.find((c) => c.slug === "climate")).toMatchObject({ name: "Climate", emoji: "🌍", listings: 0 });
    expect(cats.find((c) => c.slug === "saas")!.listings).toBeGreaterThanOrEqual(1);
  });

  it("finds listings and lets admins fix text (never money)", async () => {
    const found = await searchListings(h.db, tenantId, { q: "shady" });
    expect(found.rows).toHaveLength(1);
    expect(found.rows[0]).toMatchObject({ status: "hidden", ownerEmail: "boss@shady-site.com", totals: [{ region: "in", totalMinor: 200_000 }] });
    expect((await searchListings(h.db, tenantId, { status: "rejected" })).rows.map((r) => r.slug)).toEqual([acme.slug]);
    expect(await adminEditListing(h.db, "ops@topspot.example", { listingId: other.listingId, title: "Other Dev Tools", tagline: "Fixed typo", categorySlug: "climate" })).toMatchObject({ ok: true });
    const [l] = await h.db.select().from(listings).where(eq(listings.id, other.listingId));
    expect(l).toMatchObject({ title: "Other Dev Tools", tagline: "Fixed typo" });
  });

  it("everything above is in the audit log", async () => {
    const actions = (await getAuditLog(h.db, { q: "ops@topspot.example" })).map((a) => a.action);
    for (const a of ["admin_2fa_enabled", "region_rules_saved", "listing_approved", "listing_hidden", "listing_restored", "listing_rejected", "refund_requested", "host_banned", "host_unbanned", "category_added", "listing_edit_admin"])
      expect(actions, a).toContain(a);
  });
});

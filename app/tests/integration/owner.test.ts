import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { alertSubscriptions, auditLog, emailLog, listings, payments } from "@/db/schema";
import {
  consumeMagicLink,
  destroySession,
  getSessionUser,
  LOGIN_TOKEN_TTL_MS,
  MAX_LINKS_PER_WINDOW,
  requestMagicLink,
  safeNextPath,
  SESSION_TTL_MS,
} from "@/server/auth/magic-link";
import { startClaim } from "@/server/claims/start-claim";
import { recordClick } from "@/server/clicks/track";
import { updateAlertSettings, updateListing } from "@/server/dashboard/mutations";
import { accessibleListings, getDashboard, getListingDashboard } from "@/server/dashboard/view";
import { devTransport } from "@/server/email/send";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";

const APP = "http://localhost:3000";
const provider = new FakeProvider(`whsec_${Buffer.from("owner-dashboard-test-secret-0001").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
let clock = new Date("2026-12-03T06:00:00Z");
const tick = (m = 1) => (clock = new Date(clock.getTime() + m * 60_000));

async function pay(input: string, amountUnits: number, email: string) {
  const r = await startClaim(
    { db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock },
    { input, region: "in", amountUnits, categorySlug: "saas", email, termsAccepted: true, city: "pune" },
  );
  if (!r.ok) throw new Error(r.message);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  const s = provider.signEvent("payment.succeeded", { payment_id: `pay_${p.id.slice(0, 8)}`, checkout_session_id: p.providerCheckoutId, total_amount: p.amountMinor, currency: "INR", metadata: { paymentId: p.id } });
  await applyProviderEvent({ db: h.db, ledgerSecret: "t", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
  return r;
}

const linkFromLastEmail = async (to: string) => {
  const [m] = await h.db.select().from(emailLog).where(eq(emailLog.to, to)).orderBy(desc(emailLog.id)).limit(1);
  return new URL(m.text.match(/(http\S+\/auth\/verify\?t=\S+)/)![1]).searchParams.get("t")!;
};

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  await seedReferenceData(h.db);
});
afterAll(() => h.close());

describe("magic-link login", () => {
  const deps = () => ({ db: h.db, email: devTransport(), appUrl: APP, now: () => clock });

  it("validates the email and sends a one-time link", async () => {
    expect(await requestMagicLink(deps(), { email: "nope" })).toMatchObject({ ok: false, code: "INVALID_EMAIL" });
    expect(await requestMagicLink(deps(), { email: " Alice@Acme.in ", next: "/dashboard/acme-in" })).toEqual({ ok: true });
    const [m] = await h.db.select().from(emailLog).where(eq(emailLog.to, "alice@acme.in"));
    expect(m).toMatchObject({ kind: "magic_link", subject: "Your TopSpot login link" });
    expect(m.text).toMatch(/\/auth\/verify\?t=[A-Za-z0-9_-]{40,}/);
  });

  it("logs in once, then the link is dead", async () => {
    const token = await linkFromLastEmail("alice@acme.in");
    const first = await consumeMagicLink(h.db, token, { now: clock });
    expect(first).toMatchObject({ ok: true, email: "alice@acme.in", next: "/dashboard/acme-in" });
    expect(await consumeMagicLink(h.db, token, { now: clock })).toEqual({ ok: false, reason: "used" });
    expect(await consumeMagicLink(h.db, "garbage", { now: clock })).toEqual({ ok: false, reason: "invalid" });
    if (!first.ok) return;
    expect(await getSessionUser(h.db, first.sessionToken, clock)).toMatchObject({ email: "alice@acme.in", role: "owner" });
    expect(await getSessionUser(h.db, first.sessionToken, new Date(clock.getTime() + SESSION_TTL_MS + 1))).toBeNull();
    await destroySession(h.db, first.sessionToken);
    expect(await getSessionUser(h.db, first.sessionToken, clock)).toBeNull();
  });

  it("links expire after 15 minutes", async () => {
    await requestMagicLink(deps(), { email: "late@acme.in" });
    const token = await linkFromLastEmail("late@acme.in");
    expect(await consumeMagicLink(h.db, token, { now: new Date(clock.getTime() + LOGIN_TOKEN_TTL_MS + 1000) })).toEqual({ ok: false, reason: "expired" });
  });

  it("rate-limits link requests per email", async () => {
    for (let i = 0; i < MAX_LINKS_PER_WINDOW; i++) await requestMagicLink(deps(), { email: "spam@acme.in" });
    expect(await requestMagicLink(deps(), { email: "spam@acme.in" })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    tick(16);
    expect(await requestMagicLink(deps(), { email: "spam@acme.in" })).toEqual({ ok: true });
  });

  it("only redirects to dashboard (and, since step 7, admin) pages", () => {
    expect(safeNextPath("/dashboard/acme")).toBe("/dashboard/acme");
    expect(safeNextPath("/admin/moderation")).toBe("/admin/moderation");
    for (const bad of ["https://evil.com", "//evil.com", "/administrator", "/dashboard\\..\\x", null]) expect(safeNextPath(bad)).toBe("/dashboard");
  });
});

describe("owner dashboard", () => {
  let acmeId: string;

  it("owners, supporters and strangers see the right things", async () => {
    tick();
    await pay("acme.in", 1000, "alice@acme.in");
    tick();
    await pay("acme.in", 1500, "bob@fan.in"); // bob tops up Alice's listing
    tick();
    await pay("zeta.in", 900, "zed@zeta.in");
    [{ id: acmeId }] = await h.db.select({ id: listings.id }).from(listings).where(eq(listings.identityKey, "web:acme.in"));

    expect((await accessibleListings(h.db, "ALICE@acme.in")).get(acmeId)).toBe("owner");
    expect((await accessibleListings(h.db, "bob@fan.in")).get(acmeId)).toBe("supporter");
    expect((await accessibleListings(h.db, "carol@x.in")).size).toBe(0);
    expect(await getListingDashboard(h.db, "carol@x.in", "acme-in", clock)).toBeNull();
  });

  it("counts real clicks only (no bots, no repeats within 30 min) and computes cost per click", async () => {
    const human = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36";
    const base = { listingId: acmeId, boardKey: "in:all", region: "in", userAgent: human, referrer: "https://www.google.com/search?q=x", country: "in" };
    expect(await recordClick(h.db, { ...base, visitorHash: "v1", now: clock })).toBe("counted");
    expect(await recordClick(h.db, { ...base, visitorHash: "v1", now: new Date(clock.getTime() + 60_000) })).toBe("duplicate");
    expect(await recordClick(h.db, { ...base, visitorHash: "v2", now: clock })).toBe("counted");
    expect(await recordClick(h.db, { ...base, visitorHash: "v3", userAgent: "Twitterbot/1.0", now: clock })).toBe("bot");
    expect(await recordClick(h.db, { ...base, visitorHash: "v1", now: new Date(clock.getTime() + 31 * 60_000) })).toBe("counted");
    expect(await recordClick(h.db, { ...base, visitorHash: "v4", region: null, boardKey: null, referrer: null, now: clock })).toBe("counted");

    const [acme] = (await getDashboard(h.db, "alice@acme.in", clock)).filter((d) => d.id === acmeId);
    expect(acme.clicks).toEqual({ d7: 4, d30: 4, all: 4 });
    expect(acme.regions).toHaveLength(1);
    expect(acme.regions[0]).toMatchObject({ region: "in", totalUnits: 1500, allTimeRank: 1, allTimeOf: 2, cpcUnits: 375 });

    const detail = await getListingDashboard(h.db, "alice@acme.in", "acme-in", clock);
    expect(detail!.access).toBe("owner");
    expect(detail!.clicksByDay.at(-1)).toEqual({ day: "2026-12-03", clicks: 4 });
    expect(detail!.topReferrers[0]).toEqual({ host: "google.com", clicks: 3 });
    expect(detail!.topCountries[0]).toEqual({ country: "IN", clicks: 4 });
    expect(detail!.payments.map((p) => [p.kind, p.amountUnits, p.yours])).toEqual([
      ["raise", 500, false],
      ["new", 1000, true],
    ]);
    expect(JSON.stringify(detail!.payments)).not.toContain("bob@fan.in"); // other payers' emails never shown
    expect(detail!.rankHistory["in:all"]?.length).toBeGreaterThan(0);
  });

  it("only the owner can edit; edits are validated, moderated and audited", async () => {
    const edit = { listingId: acmeId, title: "Acme Invoices", tagline: "GST invoices in 10s", description: "", logoUrl: "https://acme.in/logo.png", categorySlug: "fintech", city: "pune" };
    expect(await updateListing(h.db, "bob@fan.in", edit)).toEqual({ ok: false, message: "Only the listing owner can edit it." });
    expect(await updateListing(h.db, "alice@acme.in", { ...edit, logoUrl: "http://acme.in/logo.png" })).toMatchObject({ ok: false, field: "logoUrl" });
    expect(await updateListing(h.db, "alice@acme.in", { ...edit, logoUrl: "https://192.168.0.1/x.png" })).toMatchObject({ ok: false, field: "logoUrl" });
    expect(await updateListing(h.db, "alice@acme.in", { ...edit, categorySlug: "nope" })).toMatchObject({ ok: false, field: "categorySlug" });
    expect(await updateListing(h.db, "alice@acme.in", { ...edit, tagline: "Hot XXX videos" })).toMatchObject({ ok: false });
    expect(await updateListing(h.db, "alice@acme.in", { ...edit, title: "<b>Acme</b> Invoices" })).toEqual({ ok: true, message: "Saved." });

    const [l] = await h.db.select().from(listings).where(eq(listings.id, acmeId));
    expect(l).toMatchObject({ title: "Acme Invoices", tagline: "GST invoices in 10s", logoUrl: "https://acme.in/logo.png", city: "pune" });
    const [a] = await h.db.select().from(auditLog).where(eq(auditLog.action, "listing_edit"));
    expect(a.actor).toBe("owner:alice@acme.in");
    const detail = await getListingDashboard(h.db, "alice@acme.in", "acme-in", clock);
    expect(detail!.listing.categorySlug).toBe("fintech");
  });

  it("alert settings: supporters and owners manage their own; strangers can't", async () => {
    const s = { listingId: acmeId, lostFirst: true, todayCrownLost: false, leftTop: 10, pause: "none" };
    expect(await updateAlertSettings(h.db, "carol@x.in", s)).toMatchObject({ ok: false });
    expect(await updateAlertSettings(h.db, "bob@fan.in", s)).toEqual({ ok: true, message: "Alert settings saved." });
    const [sub] = await h.db.select().from(alertSubscriptions).where(eq(alertSubscriptions.target, "bob@fan.in"));
    expect(sub.rules).toEqual({ lostFirst: true, todayCrownLost: false, leftTop: 10 });

    expect(await updateAlertSettings(h.db, "bob@fan.in", { ...s, pause: "24h" }, clock)).toEqual({ ok: true, message: "Alerts paused for 24 hours." });
    let d = await getListingDashboard(h.db, "bob@fan.in", "acme-in", clock);
    expect(d!.alerts.mutedUntil).toBe(new Date(clock.getTime() + 86_400_000).toISOString());
    expect(await updateAlertSettings(h.db, "bob@fan.in", { ...s, leftTop: 0, pause: "off" }, clock)).toEqual({ ok: true, message: "Alerts turned off." });
    d = await getListingDashboard(h.db, "bob@fan.in", "acme-in", clock);
    expect(d!.alerts).toMatchObject({ subscribed: false, rules: { leftTop: null } });
    expect(await updateAlertSettings(h.db, "bob@fan.in", { ...s, leftTop: 7 })).toMatchObject({ ok: false });
  });
});

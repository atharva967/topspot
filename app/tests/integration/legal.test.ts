/** Step 8: data export / account deletion (DPDP + GDPR) and cookie-consent rules. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { alertSubscriptions, auditLog, emailLog, listings, loginTokens, payments, sessions, users } from "@/db/schema";
import { deleteMyAccount, exportMyData } from "@/server/account/privacy";
import { grantAdmin } from "@/server/admin/access";
import { consumeMagicLink, getSessionUser, requestMagicLink } from "@/server/auth/magic-link";
import { startClaim } from "@/server/claims/start-claim";
import { devTransport } from "@/server/email/send";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";
import { mayRememberRegion, parseConsent } from "@/lib/consent";
import { sitemapEntries } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";

const APP = "http://localhost:3000";
const provider = new FakeProvider(`whsec_${Buffer.from("legal-step8-test-secret-0000001").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
const clock = new Date("2026-12-02T06:00:00Z");

async function pay(input: string, email: string) {
  const r = await startClaim(
    { db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock },
    { input, region: "in", amountUnits: 500, categorySlug: "saas", email, termsAccepted: true },
  );
  if (!r.ok) throw new Error(r.message);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  const s = provider.signEvent("payment.succeeded", { payment_id: `pay_${p.id.slice(0, 8)}`, checkout_session_id: p.providerCheckoutId, total_amount: p.amountMinor, currency: "INR", metadata: { paymentId: p.id } });
  await applyProviderEvent({ db: h.db, ledgerSecret: "t", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
}

async function login(email: string) {
  await requestMagicLink({ db: h.db, email: devTransport(), appUrl: APP, now: () => clock }, { email });
  const [m] = await h.db.select().from(emailLog).where(eq(emailLog.to, email)).orderBy(desc(emailLog.id)).limit(1);
  const token = new URL(m.text.match(/(http\S+\/auth\/verify\?t=\S+)/)![1]).searchParams.get("t")!;
  const r = await consumeMagicLink(h.db, token, { now: clock });
  if (!r.ok) throw new Error("login failed");
  return r.sessionToken;
}

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  await seedReferenceData(h.db);
  await pay("maker-one.in", "Maker@Example.com");
  await pay("someone-else.in", "other@example.com");
  // Outbid-alert subscriptions are normally added by the post-payment task; add them directly here.
  const ls = await h.db.select({ id: listings.id, owner: listings.ownerEmail }).from(listings);
  await h.db.insert(alertSubscriptions).values(ls.map((l) => ({ listingId: l.id, channel: "email", target: l.owner.toLowerCase(), rules: {} })));
});
afterAll(() => h.close());

describe("download my data", () => {
  it("exports account, listings, payments, alerts and emails — nobody else's", async () => {
    await login("maker@example.com");
    const data = await exportMyData(h.db, "MAKER@example.com", clock);
    expect(data.account).toMatchObject({ email: "maker@example.com", role: "owner", twoFactorEnabled: false });
    expect(data.listingsYouOwn.map((l) => l.slug)).toEqual(["maker-one-in"]);
    expect(data.paymentsYouMade).toHaveLength(1);
    expect(data.paymentsYouMade[0]).toMatchObject({ region: "in", currency: "INR", amountMinor: 50_000, status: "succeeded", listing: "maker-one-in" });
    expect(data.alertSubscriptions.length).toBeGreaterThan(0);
    expect(data.emailsWeSentYou.map((e) => e.kind)).toContain("magic_link");
    expect(data.loginSessions).toHaveLength(1);
    const json = JSON.stringify(data);
    expect(json).not.toContain("other@example.com");
    expect(json).not.toContain("someone-else");
    expect(json).not.toMatch(/totp_secret|sessionToken|ipHash/i);
  });

  it("works for a payer who never logged in", async () => {
    const data = await exportMyData(h.db, "other@example.com", clock);
    expect(data.account).toMatchObject({ note: expect.stringContaining("No login account") });
    expect(data.paymentsYouMade).toHaveLength(1);
  });
});

describe("delete my account", () => {
  it("needs the confirmation word", async () => {
    expect(await deleteMyAccount(h.db, "maker@example.com", "yes please")).toMatchObject({ ok: false });
  });

  it("erases account, sessions, alerts and emails; keeps payments and the listing", async () => {
    const token = await login("maker@example.com");
    const res = await deleteMyAccount(h.db, "maker@example.com", "delete", clock);
    expect(res).toMatchObject({ ok: true });
    expect(await getSessionUser(h.db, token, clock)).toBeNull();
    expect(await h.db.select().from(users).where(eq(users.email, "maker@example.com"))).toHaveLength(0);
    expect(await h.db.select().from(sessions)).toHaveLength(0);
    expect(await h.db.select().from(alertSubscriptions).where(eq(alertSubscriptions.target, "maker@example.com"))).toHaveLength(0);
    expect(await h.db.select().from(emailLog).where(eq(emailLog.to, "maker@example.com"))).toHaveLength(0);
    expect(await h.db.select().from(loginTokens).where(eq(loginTokens.email, "maker@example.com"))).toHaveLength(0);
    // Kept: the payment (tax law) and the public listing.
    expect(await h.db.select().from(payments).where(eq(payments.email, "maker@example.com"))).toHaveLength(1);
    expect((await h.db.select().from(listings).where(eq(listings.slug, "maker-one-in")))[0].status).toBe("live");
    // The other person's data is untouched.
    expect(await h.db.select().from(alertSubscriptions).where(eq(alertSubscriptions.target, "other@example.com"))).not.toHaveLength(0);
    // The audit entry doesn't contain the email it just erased.
    const [a] = await h.db.select().from(auditLog).where(eq(auditLog.action, "account_deleted"));
    expect(a.actor).toBe("self");
    expect(JSON.stringify(a)).not.toContain("maker@example.com");
  });

  it("admins can't delete themselves from the dashboard", async () => {
    await grantAdmin(h.db, "boss@example.com");
    expect(await deleteMyAccount(h.db, "boss@example.com", "DELETE")).toMatchObject({ ok: false, message: expect.stringContaining("Admin") });
  });
});

describe("cookie consent + legal pages in the sitemap", () => {
  it("only 'accept all' lets us remember the board region", () => {
    expect(mayRememberRegion("all")).toBe(true);
    expect(mayRememberRegion("essential")).toBe(false);
    expect(mayRememberRegion(undefined)).toBe(false);
    expect(mayRememberRegion("ALL")).toBe(false);
    expect(parseConsent("essential")).toBe("essential");
    expect(parseConsent("whatever")).toBeNull();
  });

  it("sitemap lists the help and legal pages", async () => {
    const urls = (await sitemapEntries(h.db, await getDefaultTenantId(h.db), clock)).map((e) => new URL(e.url).pathname);
    expect(urls).toEqual(expect.arrayContaining(["/rules", "/faq", "/about", "/contact", "/terms", "/privacy", "/refunds"]));
  });
});

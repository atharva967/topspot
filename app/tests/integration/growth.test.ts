/** Step 6: click rollups + public CPC, rank badge, public ledger, SEO surfaces. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { clicks, clicksDaily, listings, payments } from "@/db/schema";
import { getBadgeInfo } from "@/server/badge/badge";
import { getListingView } from "@/server/boards/listing-view";
import { getBoardView, getRegionMoney } from "@/server/boards/view";
import { startClaim } from "@/server/claims/start-claim";
import { rollupClicks } from "@/server/clicks/rollup";
import { clickCounts, lastRolledDay } from "@/server/clicks/stats";
import { recordClick } from "@/server/clicks/track";
import { countLedgerRows, getLedgerRows, getLedgerTotals, ledgerCsv } from "@/server/ledger/ledger";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";
import type { RegionCode } from "@/server/config/regions";
import { sitemapEntries, topListings } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";

const APP = "http://localhost:3000";
const provider = new FakeProvider(`whsec_${Buffer.from("growth-step6-test-secret-000001").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
let tenantId: string;
let clock = new Date("2026-12-01T06:00:00Z");
const at = (iso: string) => (clock = new Date(iso));

async function deliver(type: string, data: Record<string, unknown>) {
  const s = provider.signEvent(type, data);
  return applyProviderEvent({ db: h.db, ledgerSecret: "ledger-test", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
}

async function pay(input: string, region: RegionCode, amountUnits: number, email = "maker@example.com") {
  const r = await startClaim(
    { db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock },
    { input, region, amountUnits, categorySlug: "saas", email, termsAccepted: true, ...(region === "in" ? { city: "pune" } : {}) },
  );
  if (!r.ok) throw new Error(r.message);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  await deliver("payment.succeeded", {
    payment_id: `pay_${p.id.slice(0, 8)}`,
    checkout_session_id: p.providerCheckoutId,
    total_amount: p.amountMinor,
    currency: region === "in" ? "INR" : "USD",
    metadata: { paymentId: p.id },
  });
  const [l] = await h.db.select().from(listings).where(eq(listings.id, p.listingId));
  return { listingId: l.id, slug: l.slug, providerPaymentId: `pay_${p.id.slice(0, 8)}` };
}

const human = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36";
let n = 0;
const click = (listingId: string, region: RegionCode | null, iso: string, extra: Partial<Parameters<typeof recordClick>[1]> = {}) =>
  recordClick(h.db, {
    listingId,
    boardKey: region ? `${region}:all` : null,
    region,
    visitorHash: `visitor-${n++}`,
    userAgent: human,
    referrer: "https://news.ycombinator.com/item?id=1",
    country: "IN",
    now: new Date(iso),
    ...extra,
  });

let alpha: Awaited<ReturnType<typeof pay>>; // India only
let beta: Awaited<ReturnType<typeof pay>>; // India + Global
let gamma: Awaited<ReturnType<typeof pay>>; // Global only

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  await seedReferenceData(h.db);
  tenantId = await getDefaultTenantId(h.db);
  at("2026-12-01T06:00:00Z");
  alpha = await pay("alpha.in", "in", 1000);
  at("2026-12-01T07:00:00Z");
  beta = await pay("beta.dev", "in", 600);
  at("2026-12-01T08:00:00Z");
  await pay("beta.dev", "global", 40);
  at("2026-12-01T09:00:00Z");
  gamma = await pay("gamma.io", "global", 100);
});
afterAll(() => h.close());

describe("click rollup + public stats", () => {
  it("counts raw clicks before any rollup, skipping bots", async () => {
    await click(alpha.listingId, "in", "2026-12-01T10:00:00Z");
    await click(alpha.listingId, "in", "2026-12-01T11:00:00Z");
    await click(alpha.listingId, null, "2026-12-02T10:00:00Z"); // listing page visit, no board
    await click(alpha.listingId, "in", "2026-12-02T12:00:00Z", { userAgent: "Googlebot/2.1" });
    await click(beta.listingId, "in", "2026-12-02T12:00:00Z");
    await click(beta.listingId, "global", "2026-12-02T13:00:00Z");
    await click(beta.listingId, "global", "2026-12-04T09:00:00Z");
    const now = new Date("2026-12-04T12:00:00Z");
    const c = await clickCounts(h.db, [alpha.listingId, beta.listingId, gamma.listingId], now);
    expect(c.get(alpha.listingId)).toEqual({ d7: 3, d30: 3, all: 3, byRegion: { in: 2, unknown: 1 } });
    expect(c.get(beta.listingId)).toMatchObject({ all: 3, byRegion: { in: 1, global: 2 } });
    expect(c.get(gamma.listingId)).toBeUndefined();
    expect(await lastRolledDay(h.db)).toBeNull();
  });

  it("rolls finished UTC days only, and the totals don't change", async () => {
    const now = new Date("2026-12-04T12:00:00Z");
    const ids = [alpha.listingId, beta.listingId];
    const before = await clickCounts(h.db, ids, now);
    const r = await rollupClicks(h.db, now);
    expect(r).toMatchObject({ days: 3, from: "2026-12-01", to: "2026-12-03" });
    expect(await lastRolledDay(h.db)).toBe("2026-12-02"); // 3 Dec had no clicks
    const daily = await h.db.select().from(clicksDaily).where(eq(clicksDaily.listingId, alpha.listingId));
    expect(daily.map((d) => [d.day, d.region, d.clicks]).sort()).toEqual([
      ["2026-12-01", "in", 2],
      ["2026-12-02", "unknown", 1],
    ]);
    expect(await clickCounts(h.db, ids, now)).toEqual(before);
  });

  it("is idempotent and catches up after missed nights", async () => {
    expect(await rollupClicks(h.db, new Date("2026-12-04T12:00:00Z"))).toMatchObject({ days: 1, from: "2026-12-03" }); // quiet day re-checked
    await click(alpha.listingId, "in", "2026-12-05T10:00:00Z");
    await click(alpha.listingId, "in", "2026-12-07T10:00:00Z");
    const now = new Date("2026-12-09T00:30:00Z");
    expect(await rollupClicks(h.db, now)).toMatchObject({ from: "2026-12-03", to: "2026-12-08" });
    expect(await lastRolledDay(h.db)).toBe("2026-12-07");
    const c = (await clickCounts(h.db, [alpha.listingId], now)).get(alpha.listingId)!;
    expect(c.all).toBe(5);
    // A click straight after the rollup is still counted (raw part).
    await click(alpha.listingId, "in", "2026-12-09T00:40:00Z");
    expect((await clickCounts(h.db, [alpha.listingId], new Date("2026-12-09T01:00:00Z"))).get(alpha.listingId)!.all).toBe(6);
  });

  it("windows are UTC calendar days, today included", async () => {
    const now = new Date("2026-12-09T01:00:00Z");
    const c = (await clickCounts(h.db, [alpha.listingId], now)).get(alpha.listingId)!;
    // 7 days = 3..9 Dec: 5 Dec, 7 Dec, 9 Dec.
    expect(c.d7).toBe(3);
    expect(c.d30).toBe(6);
    const later = (await clickCounts(h.db, [alpha.listingId], new Date("2027-02-01T00:00:00Z"))).get(alpha.listingId)!;
    expect(later).toMatchObject({ d7: 0, d30: 0, all: 6 });
  });

  it("boards and listing pages show region clicks and cost per click", async () => {
    const now = new Date("2026-12-09T01:00:00Z");
    const india = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "region" }, window: { type: "all" } }, { now });
    const a = india.rows.find((r) => r.slug === alpha.slug)!;
    expect(a).toMatchObject({ clicks: 6, cpcUnits: 166.67 }); // ₹1000 ÷ (5 board + 1 untagged: India is its only region)
    const b = india.rows.find((r) => r.slug === beta.slug)!;
    expect(b).toMatchObject({ clicks: 1, cpcUnits: 600 });
    const global = await getBoardView(h.db, tenantId, { region: "global", scope: { type: "region" }, window: { type: "all" } }, { now });
    expect(global.rows.find((r) => r.slug === beta.slug)).toMatchObject({ clicks: 2, cpcUnits: 20 });
    expect(global.rows.find((r) => r.slug === gamma.slug)).toMatchObject({ clicks: 0, cpcUnits: null });

    const lv = await getListingView(h.db, tenantId, beta.slug, now);
    expect(lv!.regions.map((r) => [r.region, r.clicks, r.cpcUnits])).toEqual([
      ["global", 2, 20],
      ["in", 1, 600],
    ]);
  });
});

describe("rank badge", () => {
  it("shows the best all-time rank, or the requested region", async () => {
    expect(await getBadgeInfo(h.db, tenantId, alpha.slug)).toMatchObject({ region: "in", rank: 1, of: 2, title: "alpha.in" });
    expect(await getBadgeInfo(h.db, tenantId, beta.slug)).toMatchObject({ rank: 2 });
    expect(await getBadgeInfo(h.db, tenantId, beta.slug, "global")).toMatchObject({ region: "global", rank: 2, of: 2 });
    expect(await getBadgeInfo(h.db, tenantId, gamma.slug, "in")).toBeNull();
    expect(await getBadgeInfo(h.db, tenantId, "no-such-listing")).toBeNull();
  });
});

describe("public ledger", () => {
  it("lists every succeeded payment, newest first, totals = board counters", async () => {
    const rows = await getLedgerRows(h.db, tenantId);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.at)).toEqual([...rows.map((r) => r.at)].sort().reverse());
    expect(rows[0]).toMatchObject({ region: "global", amountMinor: 10_000, kind: "new", status: "succeeded", listing: { slug: gamma.slug } });
    expect(rows.every((r) => /^[0-9a-f]{12}$/.test(r.ref ?? ""))).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("maker@example.com");
    expect(await countLedgerRows(h.db, tenantId, "in")).toBe(2);
    const totals = await getLedgerTotals(h.db, tenantId, clock);
    for (const t of totals) {
      const money = await getRegionMoney(h.db, tenantId, t.region, clock);
      expect(t.raisedUnits).toBe(money.raisedUnits);
    }
    expect(totals.find((t) => t.region === "in")).toMatchObject({ raisedUnits: 1600, payments: 2 });
  });

  it("refunds stay listed but stop counting; hidden listings are anonymous", async () => {
    at("2026-12-09T02:00:00Z");
    await deliver("refund.succeeded", { payment_id: gamma.providerPaymentId, refund_id: "rf_growth_1" });
    const rows = await getLedgerRows(h.db, tenantId, { region: "global" });
    expect(rows.find((r) => r.listing?.slug === gamma.slug)).toMatchObject({ status: "refunded" });
    expect((await getLedgerTotals(h.db, tenantId, clock)).find((t) => t.region === "global")).toMatchObject({ raisedUnits: 40, payments: 1 });

    await h.db.update(listings).set({ status: "hidden" }).where(eq(listings.id, beta.listingId));
    const all = await getLedgerRows(h.db, tenantId);
    expect(all.filter((r) => r.listing === null)).toHaveLength(2);
    expect(JSON.stringify(all)).not.toContain(beta.slug);

    const csv = ledgerCsv(all, APP);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("paid_at_utc,region,currency,amount,type,status,counts_toward_rank,listing,listing_page,ledger_ref");
    expect(lines).toHaveLength(5);
    expect(csv).toContain(",USD,100.00,new,refunded,no,gamma.io,http://localhost:3000/p/gamma-io,");
    expect(csv).toContain(",Hidden listing,,");
    await h.db.update(listings).set({ status: "live" }).where(eq(listings.id, beta.listingId));
  });
});

describe("SEO surfaces", () => {
  it("sitemap has boards, non-empty category/city boards, live listings and past archive days", async () => {
    await h.db.update(listings).set({ status: "hidden" }).where(eq(listings.id, gamma.listingId));
    const urls = (await sitemapEntries(h.db, tenantId, new Date("2026-12-09T03:00:00Z"))).map((e) => e.url.replace(/^https?:\/\/[^/]+/, ""));
    expect(urls).toEqual(expect.arrayContaining(["/in", "/global", "/in/today", "/global/today", "/ledger", "/in/c/saas", "/global/c/saas", "/in/city/pune"]));
    expect(urls).toEqual(expect.arrayContaining([`/p/${alpha.slug}`, `/p/${beta.slug}`]));
    expect(urls).not.toContain(`/p/${gamma.slug}`);
    expect(urls).not.toContain("/in/c/ai");
    expect(urls).toContain("/in/day/2026-12-01");
    expect(urls.some((u) => u.endsWith("/day/2026-12-09"))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
    await h.db.update(listings).set({ status: "live" }).where(eq(listings.id, gamma.listingId));
  });

  it("top listings follow the board order", async () => {
    expect((await topListings(h.db, tenantId, "in", 50)).map((t) => [t.rank, t.slug, t.totalUnits])).toEqual([
      [1, alpha.slug, 1000],
      [2, beta.slug, 600],
    ]);
    expect(await topListings(h.db, tenantId, "in", 1)).toHaveLength(1);
  });

  it("raw clicks are never deleted by the rollup (owner charts need them)", async () => {
    expect(await h.db.select().from(clicks)).toHaveLength(10); // 9 visitors + 1 bot, all kept
  });
});

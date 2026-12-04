/**
 * Regression tests for security audit issues 9–17 (.data/security-audit/topspot/run-1/REPORT.md):
 * abuse limits, the page parser, the link-preview fetcher, live-update streams and moderated content.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { listings, payments, rateLimits, reports } from "@/db/schema";
import { createReport, getModerationQueue, hideListing, type ModerationDeps } from "@/server/admin/moderation";
import { requestMagicLink } from "@/server/auth/magic-link";
import { getActivity } from "@/server/boards/view";
import { resolveClaimInput } from "@/server/claims/resolve-input";
import { startClaim } from "@/server/claims/start-claim";
import { devTransport } from "@/server/email/send";
import { cleanText, parseHtmlMetadata, stripBlocks, stripTags, type ListingMetadata } from "@/server/listings/metadata";
import { makePinnedFetch, safeFetch, UnsafeUrlError } from "@/server/net/safe-fetch";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";
import { isWatching, releaseStreamSlot, reserveStreamSlot, watchRegionEvents } from "@/server/realtime/region-watch";
import { clientKey, ipv6Network } from "@/server/security/client-ip";
import { hit, LIMITS, mailboxKey, pruneRateLimits } from "@/server/security/rate-limit";

const APP = "http://localhost:3000";
const provider = new FakeProvider(`whsec_${Buffer.from("security-fixes-2-test-secret-01").toString("base64")}`, APP);
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let h: DbHandle;
let tenantId: string;
let clock = new Date("2026-12-10T06:00:00Z");
const tick = (minutes = 1) => (clock = new Date(clock.getTime() + minutes * 60_000));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const claimDeps = (ipHash?: string) => ({ db: h.db, provider, appUrl: APP, fetchMetadata: meta, now: () => clock, ipHash });
const claimInput = (input: string, email = "maker@example.com", amountUnits = 500) => ({ input, region: "in", amountUnits, categorySlug: "saas", email, termsAccepted: true });

async function claimAndPay(input: string, amountUnits: number) {
  const r = await startClaim(claimDeps(), claimInput(input, "maker@example.com", amountUnits));
  if (!r.ok) throw new Error(`${input}: ${r.message}`);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  const s = provider.signEvent("payment.succeeded", {
    payment_id: `pay_${p.id.slice(0, 8)}`,
    checkout_session_id: p.providerCheckoutId,
    total_amount: p.amountMinor,
    currency: p.currency,
    metadata: { paymentId: p.id },
  });
  const res = await applyProviderEvent({ db: h.db, ledgerSecret: "ledger-test", now: () => clock }, "fake", provider.parseWebhook(s.body, s.headers));
  expect(res).toMatchObject({ status: "applied" });
  return p;
}

async function insertListing(slug: string, status: "live" | "hidden" | "rejected", title = slug) {
  const [l] = await h.db
    .insert(listings)
    .values({ tenantId, identityKey: `web:${slug}.example.com`, kind: "web", url: `https://${slug}.example.com`, slug, title, ownerEmail: "o@example.com", status })
    .returning();
  return l;
}

const modDeps = (): ModerationDeps => ({ db: h.db, provider: { refund: async () => {} }, email: devTransport(), appUrl: APP, now: () => clock });

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  ({ tenantId } = await seedReferenceData(h.db));
});
afterAll(() => h.close());

describe("shared rate limiter", () => {
  it("counts atomically: 20 parallel hits on a limit of 10 let exactly 10 through", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => hit(h.db, "claimPerIp", "parallel", clock)));
    expect(results.filter((r) => r.ok)).toHaveLength(LIMITS.claimPerIp.max);
  });

  it("starts a fresh window after the period, and the daily cron prunes old windows", async () => {
    for (let i = 0; i < LIMITS.loginPerIp.max; i++) await hit(h.db, "loginPerIp", "window", clock);
    expect((await hit(h.db, "loginPerIp", "window", clock)).ok).toBe(false);
    const later = new Date(clock.getTime() + LIMITS.loginPerIp.windowMs);
    expect((await hit(h.db, "loginPerIp", "window", later)).ok).toBe(true);
    const before = (await h.db.select().from(rateLimits)).length;
    expect(await pruneRateLimits(h.db, new Date(clock.getTime() + 2 * 3_600_000))).toBeGreaterThan(0);
    expect((await h.db.select().from(rateLimits)).length).toBeLessThan(before);
  });

  it("treats plus-address variants as one mailbox", () => {
    expect(mailboxKey(" Victim+1@Example.com ")).toBe("victim@example.com");
    expect(mailboxKey("victim+promo+x@example.com")).toBe("victim@example.com");
  });
});

describe("9. claim starts are rate-limited", () => {
  it("per caller: the 11th claim in 10 minutes is refused before any checkout is created", async () => {
    for (let i = 0; i < LIMITS.claimPerIp.max; i++) expect(await startClaim(claimDeps("ip-claims"), claimInput(`flood-${i}.in`, `flood${i}@example.com`))).toMatchObject({ ok: true });
    const paymentsBefore = (await h.db.select().from(payments)).length;
    expect(await startClaim(claimDeps("ip-claims"), claimInput("flood-x.in", "floodx@example.com"))).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect((await h.db.select().from(payments)).length).toBe(paymentsBefore);
    tick(11);
    expect(await startClaim(claimDeps("ip-claims"), claimInput("flood-y.in", "floody@example.com"))).toMatchObject({ ok: true });
  });

  it("per email: rotating IPs doesn't help when the same mailbox is used", async () => {
    for (let i = 0; i < LIMITS.claimPerEmail.max; i++) {
      expect(await startClaim(claimDeps(`ip-mail-${i}`), claimInput(`mail-${i}.in`, `spammer+${i}@example.com`))).toMatchObject({ ok: true });
    }
    expect(await startClaim(claimDeps("ip-mail-new"), claimInput("mail-x.in", "spammer+x@example.com"))).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });
});

describe("13. login-link emails are rate-limited per caller and per mailbox", () => {
  const deps = () => ({ db: h.db, email: devTransport(), appUrl: APP, now: () => clock });

  it("one caller can't spray links at many addresses", async () => {
    for (let i = 0; i < LIMITS.loginPerIp.max; i++) expect(await requestMagicLink(deps(), { email: `user${i}@example.com`, ipHash: "ip-login" })).toEqual({ ok: true });
    expect(await requestMagicLink(deps(), { email: "another@example.com", ipHash: "ip-login" })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("plus-address variants share the victim's budget", async () => {
    for (let i = 0; i < LIMITS.loginPerMailbox.max; i++) expect(await requestMagicLink(deps(), { email: `victim+${i}@example.com` })).toEqual({ ok: true });
    expect(await requestMagicLink(deps(), { email: "victim+99@example.com" })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect(await requestMagicLink(deps(), { email: "victim@example.com" })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });
});

describe("15. reports: no IP-header bypass, bounded admin queue", () => {
  it("reads the platform IP, ignores junk headers, groups IPv6 by /64", () => {
    expect(clientKey(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.7");
    expect(clientKey(new Headers({ "x-forwarded-for": ",1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientKey(new Headers({ "x-forwarded-for": "not-an-ip" }))).toBe("unknown");
    expect(clientKey(new Headers())).toBe("unknown");
    expect(ipv6Network("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64");
    expect(ipv6Network("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });

  it("callers without an IP hash share one limited bucket instead of skipping the limit", async () => {
    const targets = await Promise.all(Array.from({ length: 6 }, (_, i) => insertListing(`reported-${i}`, "live")));
    for (let i = 0; i < 5; i++) expect(await createReport(h.db, { slug: targets[i].slug, reason: "scam" }, { ipHash: null, now: clock })).toEqual({ ok: true });
    // Before the fix a missing IP switched both checks off, so this (and every later call) was stored.
    expect(await createReport(h.db, { slug: targets[5].slug, reason: "scam" }, { ipHash: null, now: clock })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("the admin queue keeps exact counts without loading every report", async () => {
    const flooded = await insertListing("flooded", "live");
    await h.db.insert(reports).values(Array.from({ length: 600 }, (_, i) => ({ listingId: flooded.id, reason: i % 2 ? "scam" : "other", createdAt: clock })));
    const item = (await getModerationQueue(h.db, tenantId)).find((q) => q.slug === "flooded")!;
    expect(item.reports).toMatchObject({ total: 600, byReason: { scam: 300, other: 300 } });
    expect(item.reports.latest).toHaveLength(3);
  });
});

describe("10 + 16. claim-box lookup", () => {
  it("hidden or removed listings reveal nothing of their content", async () => {
    await insertListing("scam-hidden", "hidden", "Moderated Scam Title");
    await insertListing("scam-removed", "rejected", "Removed Scam Title");
    for (const input of ["scam-hidden.example.com", "scam-removed.example.com"]) {
      const res = await resolveClaimInput({ db: h.db, fetchMetadata: meta, caller: "ip-16", now: () => clock }, input);
      expect(res.body).toEqual({ ok: false, code: "UNAVAILABLE", message: "This listing can't receive new bids." });
      expect(JSON.stringify(res.body)).not.toMatch(/Scam Title|totals|logo/);
    }
  });

  it("each caller has a lookup budget and a smaller budget for fetching outside pages", async () => {
    let fetches = 0;
    const counting = async (i: { display: string }) => (fetches++, meta(i));
    for (let i = 0; i < 25; i++) {
      const res = await resolveClaimInput({ db: h.db, fetchMetadata: counting, caller: "ip-fetch", now: () => clock }, `sub${i}.attacker-site.com`);
      expect(res.status).toBe(200);
    }
    expect(fetches).toBe(LIMITS.resolveFetchPerIp.max); // the last 5 got the plain name, no outside request

    let last = 0;
    for (let i = 0; i <= LIMITS.resolvePerIp.max; i++) last = (await resolveClaimInput({ db: h.db, fetchMetadata: meta, caller: "ip-typing", now: () => clock }, "@x")).status;
    expect(last).toBe(429);
  });
});

describe("11. hostile pages can't stall the parser", () => {
  const time = (fn: () => unknown) => {
    const t = performance.now();
    fn();
    return performance.now() - t;
  };

  it("1 MB of unclosed tags parses in well under a second (was minutes)", () => {
    const n = 1_000_000;
    expect(time(() => parseHtmlMetadata(`<html><body>${"<".repeat(n)}`, "https://x.example/", "x"))).toBeLessThan(1500);
    expect(time(() => parseHtmlMetadata(`<html><head>${"<meta".repeat(60_000)}`, "https://x.example/", "x"))).toBeLessThan(1500);
    expect(time(() => parseHtmlMetadata(`<html><head>${"<title".repeat(60_000)}<body>${"<script".repeat(100_000)}`, "https://x.example/", "x"))).toBeLessThan(1500);
    expect(time(() => parseHtmlMetadata(`${"<body".repeat(200_000)}`, "https://x.example/", "x"))).toBeLessThan(1500);
    expect(time(() => cleanText("<".repeat(n), 10))).toBeLessThan(1500);
  });

  it("gives the same results as the old regexes on normal HTML", () => {
    const samples = ["a <b>bold</b> c", "x < y > z", "<<a>>", "no tags", "trail <open", "<p>1</p><p>2", "a<br/>b<img src='x'>c"];
    for (const s of samples) expect(stripTags(s)).toBe(s.replace(/<[^>]*>/g, " "));
    const blocks = ["a<script>x</script>b", "<style>.a{}</style>t<noscript>n</noscript>u", "a<script>open", "<SCRIPT>x</SCRIPT>y<script>z</script>"];
    for (const s of blocks) expect(stripBlocks(s)).toBe(s.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " "));
    const m = parseHtmlMetadata(
      `<html><head><title>Acme</title><meta property="og:description" content="Fast &amp; simple"><link rel="icon" href="/i.png"></head><body><script>bad()</script>Hello world</body></html>`,
      "https://acme.example/",
      "acme",
    );
    expect(m).toMatchObject({ title: "Acme", tagline: "Fast & simple", logoUrl: "https://acme.example/i.png", textSample: "Hello world" });
  });
});

describe("12. link previews connect only to the address that was checked", () => {
  it("a domain that answers 'public' to the check and 'private' to the connect is refused", async () => {
    let lookups = 0;
    const rebinding = async () => (lookups++ === 0 ? ["93.184.216.34"] : ["127.0.0.1"]);
    await expect(safeFetch("https://rebind.attacker.test/", { resolve: rebinding, timeoutMs: 2000 })).rejects.toThrow(UnsafeUrlError);
    expect(lookups).toBe(2); // the second (connect-time) answer was checked too
  });

  describe("the pinned transport", () => {
    let server: Server;
    let port: number;
    beforeAll(async () => {
      server = createServer((req, res) => {
        res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip", "x-host-seen": req.headers.host ?? "" });
        res.end(gzipSync("<title>Pinned OK</title>"));
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      port = (server.address() as AddressInfo).port;
    });
    afterAll(() => new Promise<void>((r) => server.close(() => r())));

    it("connects to the resolved address, keeps the hostname, and decompresses", async () => {
      // isBlocked is relaxed only here so the test can reach its own loopback server; the name never hits real DNS.
      const pinned = makePinnedFetch(async () => ["127.0.0.1"], () => false);
      const res = await pinned(new URL(`http://pinned-site.test:${port}/`), { headers: { accept: "text/html" } });
      expect(res.status).toBe(200);
      expect(res.headers.get("x-host-seen")).toBe(`pinned-site.test:${port}`);
      expect(await res.text()).toBe("<title>Pinned OK</title>");
    });

    it("with the real check, the same loopback answer is refused before connecting", async () => {
      const pinned = makePinnedFetch(async () => ["127.0.0.1"]);
      await expect(pinned(new URL(`http://pinned-site.test:${port}/`), {})).rejects.toThrow(/private/);
    });
  });
});

describe("14. live-update streams", () => {
  it("all streams on an instance share one database check per region", async () => {
    const seen = [0, 0, 0];
    const stops = seen.map((_, i) => watchRegionEvents(h.db, "in", () => seen[i]++, 20));
    expect(isWatching(h.db, "in")).toBe(true);
    await sleep(80); // first check records the current latest event
    await claimAndPay("stream-news.in", 500);
    for (let i = 0; i < 100 && seen.some((n) => n === 0); i++) await sleep(20);
    expect(seen).toEqual([1, 1, 1]);
    stops.forEach((stop) => stop());
    expect(isWatching(h.db, "in")).toBe(false);
  });

  it("caps open streams per instance", () => {
    expect(reserveStreamSlot(2)).toBe(true);
    expect(reserveStreamSlot(2)).toBe(true);
    expect(reserveStreamSlot(2)).toBe(false);
    releaseStreamSlot();
    expect(reserveStreamSlot(2)).toBe(true);
    releaseStreamSlot();
    releaseStreamSlot();
  });
});

describe("17. activity feed doesn't name hidden listings", () => {
  it("'B took #1 from A' drops A's name once A is hidden", async () => {
    const a = await claimAndPay("feed-leader.in", 2_000);
    const b = await claimAndPay("feed-challenger.in", 3_000);
    const bSlug = await slugOf(b.listingId);
    const tookFirst = async () => (await getActivity(h.db, tenantId, "in", { now: clock, limit: 50 })).find((i) => i.type === "took_first" && i.listing.slug === bSlug);
    expect((await tookFirst())?.other).toMatchObject({ title: "feed-leader.in" });
    expect(await hideListing(modDeps(), "ops@example.com", a.listingId, "Reported as a scam, checking")).toMatchObject({ ok: true });
    const after = await tookFirst();
    expect(after).toBeDefined(); // B's line stays
    expect(after?.other).toBeNull();
  });
});

async function slugOf(listingId: string) {
  return (await h.db.select({ slug: listings.slug }).from(listings).where(eq(listings.id, listingId)))[0].slug;
}

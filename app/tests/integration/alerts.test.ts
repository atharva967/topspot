import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { alertLog, alertSubscriptions, emailLog, listings, payments } from "@/db/schema";
import { runPostPaymentTasks, type PostPaymentDeps } from "@/server/alerts/post-payment";
import { getRetakeView } from "@/server/alerts/retake-view";
import { verifyLink } from "@/server/alerts/tokens";
import { unsubscribeWithToken } from "@/server/alerts/unsubscribe";
import { startClaim } from "@/server/claims/start-claim";
import { devTransport } from "@/server/email/send";
import type { ListingMetadata } from "@/server/listings/metadata";
import { applyProviderEvent, type ApplyResult } from "@/server/payments/apply-payment";
import { FakeProvider } from "@/server/payments/fake";

const KEY = `whsec_${Buffer.from("alerts-integration-test-secret-001").toString("base64")}`;
const APP = "http://localhost:3000";
const SECRET = "alerts-test-link-secret";
const provider = new FakeProvider(KEY, APP);

let h: DbHandle;
let clock = new Date("2026-12-02T05:00:00Z");
const tick = (m = 1) => (clock = new Date(clock.getTime() + m * 60_000));
const meta = async (i: { display: string }): Promise<ListingMetadata> => ({ title: i.display, tagline: null, description: null, logoUrl: null, ogImageUrl: null, textSample: "" });

let lastResult: ApplyResult | null = null;
const post: () => PostPaymentDeps = () => ({ db: h.db, email: devTransport(), appUrl: APP, linkSecret: SECRET, now: () => clock });

async function bid(input: string, amountUnits: number, email: string, retakeToken?: string) {
  const r = await startClaim(
    { db: h.db, provider, appUrl: APP, fetchMetadata: meta, retakeSecret: SECRET, now: () => clock },
    { input, region: "in", amountUnits, categorySlug: "saas", email, termsAccepted: true, retakeToken },
  );
  if (!r.ok) throw new Error(`${input}: ${r.message}`);
  const [p] = await h.db.select().from(payments).where(eq(payments.id, r.paymentId));
  const signed = provider.signEvent("payment.succeeded", {
    payment_id: `pay_${p.id.slice(0, 8)}`,
    checkout_session_id: p.providerCheckoutId,
    total_amount: p.amountMinor,
    currency: p.currency,
    metadata: { paymentId: p.id },
  });
  lastResult = await applyProviderEvent(
    {
      db: h.db,
      ledgerSecret: "t",
      now: () => clock,
      afterCommit: async (res) => {
        await runPostPaymentTasks(post(), res);
      },
    },
    "fake",
    provider.parseWebhook(signed.body, signed.headers),
  );
  return { ...r, payment: p };
}

const mails = (to?: string) =>
  h.db
    .select()
    .from(emailLog)
    .where(to ? eq(emailLog.to, to) : undefined)
    .orderBy(desc(emailLog.id));

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  await seedReferenceData(h.db);
});
afterAll(() => h.close());

describe("outbid alerts end to end", () => {
  it("first buyer gets a receipt and is subscribed", async () => {
    await bid("acme.in", 1000, "Alice@Acme.in");
    const m = await mails("alice@acme.in");
    expect(m.map((x) => x.kind)).toEqual(["receipt"]);
    expect(m[0].subject).toMatch(/You're #1 on TopSpot — receipt for ₹1,000/);
    expect(m[0].provider).toBe("dev");
    const subs = await h.db.select().from(alertSubscriptions);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ channel: "email", target: "alice@acme.in" });
  });

  it("being passed for #1 sends one alert with a working retake link", async () => {
    tick();
    await bid("zeta.in", 1200, "bob@zeta.in");
    const [alert] = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid");
    expect(alert).toBeDefined();
    expect(alert.subject).toBe("zeta.in took #1 from acme.in — retake for ₹400 more");
    expect(alert.html).toContain("#1 on the India board");
    expect(alert.text).toMatch(/Also changed: #1 today on the India board · #1 on the SaaS board/);

    const url = new URL(alert.text.match(/Retake for [^:]+: (\S+)/)![1]);
    const token = url.searchParams.get("t")!;
    const view = await getRetakeView(h.db, token, SECRET, clock.getTime());
    expect(view).toMatchObject({ ok: true, targetRank: 1, currentRank: 2, currentTotalUnits: 1000, neededTotalUnits: 1400, rival: { title: "zeta.in" } });
    expect(alert.text).toContain("Retake for ₹400 more");
    // the payer of the winning bid is not alerted about their own move
    expect((await mails("bob@zeta.in")).map((x) => x.kind)).toEqual(["receipt"]);
    const log = await h.db.select().from(alertLog);
    expect(log.filter((l) => l.status === "sent").map((l) => l.boardKey).sort()).toEqual(["in:all", "in:cat:saas:all", "in:today:2026-12-02"]);
  });

  it("receipts show the real current ranks, not just boards that moved", async () => {
    const [r] = await mails("bob@zeta.in");
    expect(r.kind).toBe("receipt");
    expect(r.text).toContain("India · all-time: #1");
    expect(r.text).toContain("India · today: #1");
  });

  it("retaking via the link is recorded as a retake and alerts the other side", async () => {
    tick();
    const [alert] = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid");
    const token = new URL(alert.text.match(/Retake for [^:]+: (\S+)/)![1]).searchParams.get("t")!;
    const view = await getRetakeView(h.db, token, SECRET, clock.getTime());
    if (!view.ok) throw new Error("view");
    const r = await bid("acme.in", view.neededTotalUnits, "alice@acme.in", token);
    expect(r.payment.kind).toBe("retake");
    expect((await mails("bob@zeta.in")).filter((x) => x.kind === "outbid")).toHaveLength(1);
    const again = await getRetakeView(h.db, token, SECRET, clock.getTime());
    expect(again).toMatchObject({ ok: true, alreadyThere: true, currentRank: 1 });
  });

  it("a forged or someone else's retake token doesn't count as a retake", async () => {
    tick();
    const [bobAlert] = (await mails("bob@zeta.in")).filter((x) => x.kind === "outbid");
    const bobToken = new URL(bobAlert.text.match(/Retake for [^:]+: (\S+)/)![1]).searchParams.get("t")!;
    const r = await bid("acme.in", 1500, "alice@acme.in", bobToken); // token is for zeta, not acme
    expect(r.payment.kind).toBe("raise");
    expect(verifyLink(`${bobToken}x`, "retake", SECRET).ok).toBe(false);
  });

  it("throttles repeat alerts on the same board within 10 minutes", async () => {
    tick();
    const before = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid").length;
    await bid("zeta.in", 2000, "bob@zeta.in"); // alice loses #1 again, minutes after the last alert
    const after = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid").length;
    // last alert to alice was > 10 min ago? no — only a few minutes: throttled
    expect(after).toBe(before);
    expect((await h.db.select().from(alertLog).where(eq(alertLog.status, "throttled"))).length).toBeGreaterThan(0);

    tick(11);
    await bid("acme.in", 2700, "alice@acme.in");
    tick();
    await bid("zeta.in", 3000, "bob@zeta.in");
    expect((await mails("alice@acme.in")).filter((x) => x.kind === "outbid").length).toBe(before + 1);
  });

  it("unsubscribe stops alerts but keeps receipts", async () => {
    const [alert] = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid");
    const unsubToken = new URL(alert.text.match(/Turn off these alerts: (\S+)/)![1]).searchParams.get("t")!;
    expect(await unsubscribeWithToken(h.db, unsubToken, SECRET)).toEqual({ ok: true, listingTitle: "acme.in" });
    expect(await unsubscribeWithToken(h.db, `${unsubToken}x`, SECRET)).toEqual({ ok: false });

    tick(15);
    await bid("acme.in", 3500, "alice@acme.in");
    const count = (await mails("alice@acme.in")).filter((x) => x.kind === "outbid").length;
    tick();
    await bid("zeta.in", 4000, "bob@zeta.in");
    const m = await mails("alice@acme.in");
    expect(m.filter((x) => x.kind === "outbid").length).toBe(count);
    expect(m[0].kind).toBe("receipt");
  });

  it("refunds never trigger outbid alerts", async () => {
    const [z] = await h.db.select().from(listings).where(eq(listings.identityKey, "web:zeta.in"));
    const [zp] = await h.db.select().from(payments).where(and(eq(payments.listingId, z.id), eq(payments.status, "succeeded"))).limit(1);
    const before = (await mails()).length;
    const signed = provider.signEvent("refund.succeeded", { payment_id: zp.providerPaymentId, refund_id: "rf" });
    const res = await applyProviderEvent({ db: h.db, ledgerSecret: "t", now: () => clock }, "fake", provider.parseWebhook(signed.body, signed.headers));
    expect(res).toMatchObject({ status: "applied", action: "refunded" });
    if (res.status === "applied") expect(await runPostPaymentTasks(post(), res)).toEqual({ sent: 0, throttled: 0, failed: 0 });
    expect((await mails()).length).toBe(before);
    expect(lastResult?.status).toBe("applied");
  });
});

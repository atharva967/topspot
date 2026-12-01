import { describe, expect, it } from "vitest";
import { REGIONS } from "@/server/config/regions";
import { DEFAULT_ALERT_RULES, describeLoss, detectLosses, summarizeLoss } from "@/server/alerts/detect";
import { retakeLink, RETAKE_TTL_MS, signLink, unsubscribeLink, verifyLink } from "@/server/alerts/tokens";
import { esc, outbidEmail } from "@/server/email/templates";
import type { BoardChange } from "@/server/payments/apply-payment";
import { totalNeededForRank } from "@/server/ranking/retake";
import type { Standing } from "@/server/ranking/standings";

const SECRET = "test-secret";

describe("signed links", () => {
  it("round-trips and rejects tampering, wrong kind and expiry", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    const t = signLink({ k: "retake", l: "L1", b: "in:all", r: 1, exp: now + 1000 }, SECRET);
    expect(verifyLink(t, "retake", SECRET, now)).toMatchObject({ ok: true, payload: { l: "L1", b: "in:all", r: 1 } });
    expect(verifyLink(t, "retake", "other-secret", now)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyLink(t, "unsub", SECRET, now)).toEqual({ ok: false, reason: "wrong_kind" });
    expect(verifyLink(t, "retake", SECRET, now + 2000)).toEqual({ ok: false, reason: "expired" });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ k: "retake", l: "L2", b: "in:all", r: 1, exp: now + 1000 })).toString("base64url");
    expect(verifyLink(`${forged}.${sig}`, "retake", SECRET, now)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyLink(`${body}`, "retake", SECRET, now)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyLink("", "retake", SECRET, now)).toEqual({ ok: false, reason: "malformed" });
  });

  it("builds retake (72 h) and unsubscribe (1 year) URLs", () => {
    const now = Date.now();
    const url = new URL(retakeLink("https://topspot.test", SECRET, { listingId: "L1", boardKey: "in:all", rank: 2 }, now));
    expect(url.pathname).toBe("/claim");
    const v = verifyLink(url.searchParams.get("t")!, "retake", SECRET, now);
    expect(v.ok && v.payload.exp).toBe(now + RETAKE_TTL_MS);
    const u = new URL(unsubscribeLink("https://topspot.test", SECRET, "S1", now));
    expect(verifyLink(u.searchParams.get("t")!, "unsub", SECRET, now + 300 * 86_400_000)).toMatchObject({ ok: true, payload: { s: "S1" } });
  });
});

describe("totalNeededForRank", () => {
  const t0 = new Date("2026-12-01T00:00:00Z");
  const s = (id: string, units: number): Standing => ({ listingId: id, totalMinor: units * 100, reachedAt: t0 });
  const IN = REGIONS.in;

  it("retaking #1 follows the take-#1 rule", () => {
    // Zeta now #1 with ₹2,700; we have ₹2,400 → need max(2700+200, 2835) = 2,900
    expect(totalNeededForRank({ rules: IN, standings: [s("zeta", 2700), s("me", 2400)], listingId: "me", targetRank: 1, currentTotalUnits: 2400 })).toBe(2900);
  });
  it("getting back to #3 means passing whoever is #3 without us", () => {
    const st = [s("a", 5000), s("b", 4000), s("c", 3000), s("me", 2000)];
    expect(totalNeededForRank({ rules: IN, standings: st, listingId: "me", targetRank: 3, currentTotalUnits: 2000 })).toBe(3001);
  });
  it("converts a today-board gap into a new all-time total", () => {
    // today: rival 900, me 300 today; my all-time total is 5,000 → need +800 today → 5,800
    const today = [s("rival", 900), s("me", 300)];
    expect(totalNeededForRank({ rules: IN, standings: today, listingId: "me", targetRank: 1, currentTotalUnits: 5000 })).toBe(5800);
  });
  it("never asks for less than a valid raise, never more than the max", () => {
    expect(totalNeededForRank({ rules: IN, standings: [s("me", 2000)], listingId: "me", targetRank: 1, currentTotalUnits: 2000 })).toBe(2050);
    expect(totalNeededForRank({ rules: IN, standings: [s("x", 9_999_999)], listingId: "me", targetRank: 1, currentTotalUnits: 0 })).toBe(IN.maxBidUnits);
  });
});

describe("detectLosses", () => {
  const board = (boardKey: string, changes: BoardChange["changes"], newLeader: string | null, previousLeader: string | null): BoardChange => ({
    boardKey,
    changes,
    newLeader,
    previousLeader,
  });
  const boards: BoardChange[] = [
    board("in:all", [{ listingId: "zeta", before: 3, after: 1 }, { listingId: "me", before: 1, after: 2 }, { listingId: "b", before: 2, after: 3 }], "zeta", "me"),
    board("in:today:2026-12-01", [{ listingId: "zeta", before: null, after: 1 }, { listingId: "me", before: 1, after: 2 }], "zeta", "me"),
    board("in:cat:saas:all", [{ listingId: "zeta", before: 2, after: 1 }, { listingId: "me", before: 1, after: 2 }], "zeta", "me"),
    board("in:city:jaipur:all", [{ listingId: "x", before: 4, after: 3 }, { listingId: "me", before: 3, after: 4 }], "q", "q"),
  ];

  it("finds every loss, most important first", () => {
    const l = detectLosses(boards, "me", DEFAULT_ALERT_RULES);
    expect(l.map((x) => [x.boardKey, x.kind])).toEqual([
      ["in:all", "lost_first"],
      ["in:today:2026-12-01", "lost_today_crown"],
      ["in:cat:saas:all", "lost_first"],
    ]);
    expect(l[0].rivalListingId).toBe("zeta");
  });
  it("respects the subscriber's rules", () => {
    expect(detectLosses(boards, "me", { lostFirst: false, leftTop: null, todayCrownLost: true }).map((x) => x.kind)).toEqual(["lost_today_crown"]);
    expect(detectLosses(boards, "me", { lostFirst: false, leftTop: null, todayCrownLost: false })).toEqual([]);
  });
  it("detects dropping out of the top 3 and ignores moving up", () => {
    const drop = [board("in:all", [{ listingId: "me", before: 3, after: 4 }], "a", "a")];
    expect(detectLosses(drop, "me", DEFAULT_ALERT_RULES)).toMatchObject([{ kind: "left_top", before: 3, after: 4 }]);
    expect(detectLosses(drop, "x", DEFAULT_ALERT_RULES)).toEqual([]);
    const within = [board("in:all", [{ listingId: "me", before: 2, after: 3 }], "a", "a")];
    expect(detectLosses(within, "me", DEFAULT_ALERT_RULES)).toEqual([]);
    expect(detectLosses(boards, "zeta", DEFAULT_ALERT_RULES)).toEqual([]);
  });
  it("summarizes losses for subject lines", () => {
    const [first, today] = detectLosses(boards, "me", DEFAULT_ALERT_RULES);
    expect(summarizeLoss(first, "Acme", "Zeta")).toBe("Zeta took #1 from Acme");
    expect(summarizeLoss(today, "Acme", null)).toBe("Someone took today's #1 from Acme");
    const [drop] = detectLosses([board("in:all", [{ listingId: "me", before: 3, after: 5 }], "a", "a")], "me", DEFAULT_ALERT_RULES);
    expect(summarizeLoss(drop, "Acme", "Zeta")).toBe("Acme dropped to #5");
    const [, , cat] = detectLosses(boards, "me", DEFAULT_ALERT_RULES);
    expect(summarizeLoss(cat, "Acme", "Zeta", { category: "SaaS" })).toBe("Zeta took #1 in SaaS from Acme");
  });
  it("describes losses in plain words", () => {
    const [first, today, cat] = detectLosses(boards, "me", DEFAULT_ALERT_RULES);
    const names = { region: "India", category: "SaaS", city: "Jaipur" };
    expect(describeLoss(first, names)).toBe("#1 on the India board");
    expect(describeLoss(today, names)).toBe("#1 today on the India board");
    expect(describeLoss(cat, names)).toBe("#1 on the SaaS board");
  });
});

describe("email templates", () => {
  it("escape user-supplied text", () => {
    expect(esc(`<script>"x"&'y'</script>`)).toBe("&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;");
    const m = outbidEmail({
      region: "in",
      listingTitle: "<b>Evil</b>",
      rivalTitle: "Zeta",
      summary: "Zeta took #1 from <b>Evil</b>",
      headline: "#1 on the India board",
      otherLosses: [],
      retakePrice: "₹500 more",
      retakeUrl: "https://topspot.test/claim?t=abc",
      listingUrl: "https://topspot.test/p/evil",
      unsubscribeUrl: "https://topspot.test/alerts/unsubscribe?t=def",
    });
    expect(m.html).not.toContain("<b>Evil</b>");
    expect(m.html).toContain("&lt;b&gt;Evil&lt;/b&gt;");
    expect(m.subject).toBe("Zeta took #1 from <b>Evil</b> — retake for ₹500 more");
    expect(m.text).toContain("https://topspot.test/claim?t=abc");
  });
});

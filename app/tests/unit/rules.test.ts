import { describe, expect, it } from "vitest";
import { REGIONS } from "@/server/config/regions";
import { bidErrorMessage, checkBid, minToOvertake, minToTakeFirst } from "@/server/ranking/rules";

const G = REGIONS.global; // $5 min, +$1 raise, #1 = +max($5, 5%)
const IN = REGIONS.in; // ₹199 min, +₹50 raise, #1 = +max(₹200, 5%)

describe("minToTakeFirst", () => {
  it("empty board → region minimum", () => {
    expect(minToTakeFirst(G, null)).toBe(5);
    expect(minToTakeFirst(IN, null)).toBe(199);
    expect(minToTakeFirst(IN, 0)).toBe(199);
  });

  it("small boards use the absolute step", () => {
    expect(minToTakeFirst(G, 10)).toBe(15); // 10+5 > ceil(10.5)
    expect(minToTakeFirst(IN, 2400)).toBe(2600); // 2400+200 > 2520
  });

  it("big boards use the percentage", () => {
    expect(minToTakeFirst(G, 17_001)).toBe(17_852); // ceil(17001 × 1.05) = 17851.05 → 17852
    expect(minToTakeFirst(IN, 100_000)).toBe(105_000); // exactly 5% — no float drift
  });

  it("never below the minimum bid", () => {
    expect(minToTakeFirst({ ...IN, takeFirstAbsUnits: 0, takeFirstPct: 0 }, 1)).toBe(199);
  });
});

describe("minToOvertake", () => {
  it("new listing must beat the row above and the minimum", () => {
    expect(minToOvertake(IN, 1900)).toBe(1901);
    expect(minToOvertake(IN, 100)).toBe(199);
  });
  it("existing listing must also add at least the raise step", () => {
    expect(minToOvertake(IN, 1900, 1880)).toBe(1930); // 1880+50
    expect(minToOvertake(G, 40, 10)).toBe(41);
  });
});

describe("checkBid", () => {
  it("new listing: charge = total", () => {
    expect(checkBid(IN, 0, 499)).toEqual({ ok: true, kind: "new", chargeUnits: 499, newTotalUnits: 499 });
  });
  it("new listing below minimum", () => {
    expect(checkBid(IN, 0, 198)).toEqual({ ok: false, code: "BELOW_MIN", minTotalUnits: 199 });
    expect(checkBid(G, 0, 4)).toMatchObject({ ok: false, code: "BELOW_MIN" });
  });
  it("raise: pay only the difference", () => {
    expect(checkBid(IN, 1200, 2000)).toEqual({ ok: true, kind: "raise", chargeUnits: 800, newTotalUnits: 2000 });
    expect(checkBid(G, 5, 6)).toMatchObject({ ok: true, chargeUnits: 1 });
  });
  it("raise smaller than the step is rejected", () => {
    expect(checkBid(IN, 1200, 1249)).toEqual({ ok: false, code: "RAISE_TOO_SMALL", minTotalUnits: 1250 });
    expect(checkBid(IN, 1200, 1200)).toMatchObject({ ok: false, code: "RAISE_TOO_SMALL" });
    expect(checkBid(IN, 1200, 900)).toMatchObject({ ok: false, code: "RAISE_TOO_SMALL" });
  });
  it("rejects non-integers and the maximum", () => {
    expect(checkBid(G, 0, 5.5)).toEqual({ ok: false, code: "NOT_INTEGER" });
    expect(checkBid(G, 0, Number.NaN)).toEqual({ ok: false, code: "NOT_INTEGER" });
    expect(checkBid(G, -1, 10)).toEqual({ ok: false, code: "NOT_INTEGER" });
    expect(checkBid(G, 0, 1_000_000)).toEqual({ ok: false, code: "ABOVE_MAX", maxTotalUnits: 999_999 });
    expect(checkBid(G, 0, 999_999)).toMatchObject({ ok: true });
  });
  it("has readable error messages", () => {
    const fmt = (n: number) => `₹${n}`;
    const err = checkBid(IN, 0, 10);
    if (err.ok) throw new Error("expected failure");
    expect(bidErrorMessage(err, fmt)).toBe("The minimum for a new listing is ₹199.");
  });
});

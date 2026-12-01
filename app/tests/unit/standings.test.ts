import { describe, expect, it } from "vitest";
import {
  diffRanks,
  rankForTotal,
  rankStandings,
  unitsFromZsetScore,
  zsetScore,
  type Standing,
} from "@/server/ranking/standings";

const t = (iso: string) => new Date(iso);
const s = (id: string, total: number, at: string): Standing => ({ listingId: id, totalMinor: total, reachedAt: t(at) });

describe("rankStandings", () => {
  it("orders by total desc, then earliest reachedAt", () => {
    const ranked = rankStandings([
      s("late", 500, "2026-12-01T10:00:00Z"),
      s("top", 900, "2026-12-01T12:00:00Z"),
      s("early", 500, "2026-12-01T09:00:00Z"),
      s("zero", 0, "2026-12-01T08:00:00Z"),
    ]);
    expect(ranked.map((r) => [r.listingId, r.rank])).toEqual([
      ["top", 1],
      ["early", 2],
      ["late", 3],
    ]);
  });
});

describe("rankForTotal", () => {
  const board = [s("a", 2400_00, "2026-12-01T09:00:00Z"), s("b", 1900_00, "2026-12-01T09:30:00Z"), s("c", 500_00, "2026-12-01T10:00:00Z")];
  const now = t("2026-12-01T11:00:00Z");

  it("new listing", () => {
    expect(rankForTotal(board, { newTotalMinor: 2600_00, at: now })).toBe(1);
    expect(rankForTotal(board, { newTotalMinor: 1000_00, at: now })).toBe(3);
    expect(rankForTotal(board, { newTotalMinor: 100_00, at: now })).toBe(4);
  });
  it("a tie goes to whoever reached it first", () => {
    expect(rankForTotal(board, { newTotalMinor: 2400_00, at: now })).toBe(2);
  });
  it("existing listing ignores its own old standing", () => {
    expect(rankForTotal(board, { listingId: "c", newTotalMinor: 2000_00, at: now })).toBe(2);
    expect(rankForTotal(board, { listingId: "a", newTotalMinor: 2500_00, at: now })).toBe(1);
  });
});

describe("zsetScore", () => {
  it("higher total always wins", () => {
    expect(zsetScore(101, t("2026-01-01T00:00:00Z"))).toBeLessThan(zsetScore(102, t("2090-01-01T00:00:00Z")));
  });
  it("same total → earlier time scores higher", () => {
    expect(zsetScore(500, t("2026-12-01T09:00:00Z"))).toBeGreaterThan(zsetScore(500, t("2026-12-01T09:01:00Z")));
  });
  it("is exact at the largest INR total", () => {
    const a = zsetScore(9_999_999, t("2026-12-01T09:00:00Z"));
    const b = zsetScore(9_999_999, t("2026-12-01T09:01:00Z"));
    expect(a).toBeGreaterThan(b);
    expect(unitsFromZsetScore(a)).toBe(9_999_999);
  });
  it("round-trips units", () => {
    expect(unitsFromZsetScore(zsetScore(2400, new Date()))).toBe(2400);
    expect(unitsFromZsetScore(zsetScore(5, t("2026-01-01T00:00:00Z")))).toBe(5);
  });
});

describe("diffRanks", () => {
  it("reports who moved, including drops off the board", () => {
    const before = rankStandings([s("a", 300, "2026-12-01T09:00:00Z"), s("b", 200, "2026-12-01T09:00:00Z")]);
    const after = rankStandings([s("c", 400, "2026-12-01T10:00:00Z"), ...before]);
    expect(diffRanks(before, after)).toEqual([
      { listingId: "c", before: null, after: 1 },
      { listingId: "a", before: 1, after: 2 },
      { listingId: "b", before: 2, after: 3 },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { boardPath, parseBoardPath } from "@/lib/paths";
import { duration, money, ordinal, timeAgo } from "@/lib/format";

describe("board paths", () => {
  it.each([
    ["in", { type: "region" }, "all", "/in"],
    ["in", { type: "region" }, "today", "/in/today"],
    ["global", { type: "category", slug: "saas" }, "all", "/global/c/saas"],
    ["in", { type: "category", slug: "saas" }, "today", "/in/c/saas/today"],
    ["in", { type: "city", slug: "jaipur" }, "today", "/in/city/jaipur/today"],
  ] as const)("%s %j %s → %s", (region, scope, window, path) => {
    expect(boardPath(region, scope, window)).toBe(path);
    expect(parseBoardPath(path)).toEqual({ region, scope, window });
  });

  it("ignores non-board paths", () => {
    expect(parseBoardPath("/p/acme")).toBeNull();
    expect(parseBoardPath("/us")).toBeNull();
    expect(parseBoardPath("/in/day/2026-12-01")).toBeNull();
  });
});

describe("formatting", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  it("timeAgo", () => {
    expect(timeAgo("2026-12-10T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-12-10T11:55:00Z", now)).toBe("5m ago");
    expect(timeAgo("2026-12-10T09:00:00Z", now)).toBe("3h ago");
    expect(timeAgo("2026-12-08T12:00:00Z", now)).toBe("2d ago");
  });
  it("duration", () => {
    expect(duration("2026-12-10T11:58:00Z", now)).toBe("2m");
    expect(duration("2026-12-10T09:30:00Z", now)).toBe("2h 30m");
    expect(duration("2026-12-07T08:00:00Z", now)).toBe("3d 4h");
  });
  it("money + ordinal", () => {
    expect(money(250000, "in")).toBe("₹2,50,000");
    expect(money(250000, "global")).toBe("$250,000");
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st"]);
  });
});

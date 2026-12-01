import { describe, expect, it } from "vitest";
import { REGIONS } from "@/server/config/regions";
import {
  addDays,
  affectedBoardKeys,
  boardKey,
  dayWindow,
  isoWeekKey,
  localDate,
  msUntilReset,
  parseBoardKey,
  todayWindow,
  tzOffsetMinutes,
} from "@/server/ranking/windows";

const t = (iso: string) => new Date(iso);

describe("local dates", () => {
  it("IST is UTC+5:30", () => {
    expect(tzOffsetMinutes(t("2026-12-15T00:00:00Z"), "Asia/Kolkata")).toBe(330);
    expect(tzOffsetMinutes(t("2026-12-15T00:00:00Z"), "UTC")).toBe(0);
  });

  it("the same instant can be different days on the two boards", () => {
    const instant = t("2026-12-15T19:00:00Z"); // 00:30 IST on the 16th
    expect(localDate(instant, "UTC")).toBe("2026-12-15");
    expect(localDate(instant, "Asia/Kolkata")).toBe("2026-12-16");
  });

  it("addDays crosses months and leap years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("day windows", () => {
  it("India day = 18:30 UTC → 18:30 UTC", () => {
    const w = dayWindow("2026-12-16", REGIONS.in);
    expect(w.start.toISOString()).toBe("2026-12-15T18:30:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-16T18:30:00.000Z");
  });

  it("Global day = UTC midnight → midnight", () => {
    const w = dayWindow("2026-12-16", REGIONS.global);
    expect(w.start.toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-17T00:00:00.000Z");
  });

  it("windows are half-open at the IST midnight edge", () => {
    const justBefore = t("2026-12-16T18:29:59.999Z");
    const atMidnight = t("2026-12-16T18:30:00.000Z");
    expect(todayWindow(REGIONS.in, justBefore).date).toBe("2026-12-16");
    expect(todayWindow(REGIONS.in, atMidnight).date).toBe("2026-12-17");
    expect(msUntilReset(REGIONS.in, justBefore)).toBe(1);
  });

  it("rejects impossible dates", () => {
    expect(() => dayWindow("2026-02-30", REGIONS.in)).toThrow();
    expect(() => dayWindow("2026-1-5", REGIONS.in)).toThrow();
  });

  it("ISO weeks", () => {
    expect(isoWeekKey("2026-12-14")).toBe("2026-W51"); // Monday
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
  });
});

describe("board keys", () => {
  it("builds and parses every board type", () => {
    const keys = [
      "in:all",
      "global:all",
      "in:today:2026-12-15",
      "global:cat:saas:all",
      "in:cat:developer-tools:today:2026-12-15",
      "in:city:bengaluru:all",
      "in:city:delhi-ncr:today:2026-12-15",
    ];
    for (const key of keys) {
      const ref = parseBoardKey(key);
      expect(ref, key).not.toBeNull();
      expect(boardKey(ref!)).toBe(key);
    }
  });

  it("rejects bad keys", () => {
    for (const key of ["", "us:all", "in", "in:today", "in:today:2026-13-01", "global:city:mumbai:all", "in:cat:Bad Slug:all", "in:all:extra"]) {
      expect(parseBoardKey(key), key).toBeNull();
    }
  });

  it("lists every board a payment counts on", () => {
    expect(
      affectedBoardKeys({ region: "in", timezone: "Asia/Kolkata", categorySlug: "saas", city: "jaipur", at: t("2026-12-15T19:00:00Z") }),
    ).toEqual([
      "in:all",
      "in:today:2026-12-16",
      "in:cat:saas:all",
      "in:cat:saas:today:2026-12-16",
      "in:city:jaipur:all",
      "in:city:jaipur:today:2026-12-16",
    ]);
    expect(affectedBoardKeys({ region: "global", timezone: "UTC", categorySlug: null, city: "jaipur", at: t("2026-12-15T19:00:00Z") })).toEqual([
      "global:all",
      "global:today:2026-12-15",
    ]);
  });
});

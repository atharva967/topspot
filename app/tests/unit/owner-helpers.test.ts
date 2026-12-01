import { describe, expect, it } from "vitest";
import { REGIONS } from "@/server/config/regions";
import { isBotUserAgent, referrerHost } from "@/server/clicks/track";
import { costPerClick } from "@/server/clicks/stats";
import { formatPrecise } from "@/server/money";

describe("click helpers", () => {
  it("spots bots and link previewers", () => {
    for (const ua of ["Googlebot/2.1", "facebookexternalhit/1.1", "WhatsApp/2.23", "LinkedInBot/1.0", "curl/8.4", "HeadlessChrome", "", null])
      expect(isBotUserAgent(ua), String(ua)).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
  });
  it("keeps only the referrer's host", () => {
    expect(referrerHost("https://www.google.com/search?q=private")).toBe("google.com");
    expect(referrerHost("not a url")).toBeNull();
    expect(referrerHost(null)).toBeNull();
  });
});

describe("cost per click", () => {
  const c = { d7: 0, d30: 0, all: 0, byRegion: { in: 3, global: 2, unknown: 1 } };
  it("uses the region's own clicks, plus untagged clicks when it's the only region", () => {
    expect(costPerClick(900, c, "in", false)).toBe(300);
    expect(costPerClick(900, c, "in", true)).toBe(225);
    expect(costPerClick(5, c, "global", false)).toBe(2.5);
    expect(costPerClick(100, undefined, "in", true)).toBeNull();
    expect(costPerClick(100, { ...c, byRegion: {} }, "in", true)).toBeNull();
  });
  it("formats with 2 decimals", () => {
    expect(formatPrecise(2.5, REGIONS.global)).toBe("$2.50");
    expect(formatPrecise(1234.5, REGIONS.in)).toBe("₹1,234.50");
  });
});

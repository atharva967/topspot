import { describe, expect, it } from "vitest";
import { badgeEmbed, renderBadgeSvg, textWidth, type BadgeInfo } from "@/server/badge/badge";
import { addDays, costPerClick, regionClicks, utcDay } from "@/server/clicks/stats";
import { csvCell, ledgerCsv, type LedgerRow } from "@/server/ledger/ledger";
import { llmsText, pageMeta } from "@/server/seo/seo";
import { jsonLdString } from "@/components/seo/json-ld";
import { compactCount, cpc } from "@/lib/format";

const info: BadgeInfo = { slug: "acme-com", title: `Acme <b>"&'`, region: "in", rank: 3, of: 412 };

describe("rank badge", () => {
  it("renders the rank, region colours and an escaped accessible title", () => {
    const svg = renderBadgeSvg(info);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="\d+" height="28"/);
    expect(svg).toContain(">#3 · India</text>");
    expect(svg).toContain("#f26b1d");
    expect(svg).toContain("Acme &lt;b&gt;&quot;&amp;&#39; is #3 of 412 on the TopSpot India board");
    expect(svg).not.toContain("<b>");
    expect(svg).not.toMatch(/<script|href=|xlink/i);
  });
  it("falls back to a grey 'not ranked' badge and supports a light theme", () => {
    const svg = renderBadgeSvg(null, "light");
    expect(svg).toContain(">not ranked</text>");
    expect(svg).toContain("#f3f1ec");
    expect(renderBadgeSvg({ ...info, region: "global" })).toContain("#6d4aff");
  });
  it("grows with the text", () => {
    const w = (s: string) => Number(renderBadgeSvg({ ...info, rank: Number(s) }).match(/width="(\d+)"/)![1]);
    expect(w("1234")).toBeGreaterThan(w("1"));
    expect(textWidth("MW")).toBeGreaterThan(textWidth("il"));
  });
  it("embed snippets link to the listing page with utm_source=badge", () => {
    const e = badgeEmbed("https://topspot.example/", "acme-com", `Acme "Pro"`);
    expect(e.imageUrl).toBe("https://topspot.example/badge/acme-com.svg");
    expect(e.linkUrl).toBe("https://topspot.example/p/acme-com?utm_source=badge");
    expect(e.html).toBe(
      '<a href="https://topspot.example/p/acme-com?utm_source=badge" target="_blank" rel="noopener"><img src="https://topspot.example/badge/acme-com.svg" alt="Acme &quot;Pro&quot; on TopSpot" height="28"></a>',
    );
    expect(e.markdown).toBe('[![Acme "Pro" on TopSpot](https://topspot.example/badge/acme-com.svg)](https://topspot.example/p/acme-com?utm_source=badge)');
  });
});

describe("ledger CSV", () => {
  it("quotes when needed and neutralises spreadsheet formulas", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+1")).toBe(`"'+1"`);
    expect(csvCell("@cmd")).toBe(`"'@cmd"`);
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell(null)).toBe("");
  });
  it("writes one row per payment with amounts in currency units", () => {
    const rows: LedgerRow[] = [
      { at: "2026-12-01T06:00:00.000Z", region: "in", amountMinor: 19_900, kind: "new", status: "succeeded", ref: "abc123def456", listing: { slug: "acme-com", title: "Acme, Inc." } },
      { at: "2026-12-01T05:00:00.000Z", region: "global", amountMinor: 500, kind: "raise", status: "refunded", ref: null, listing: null },
    ];
    expect(ledgerCsv(rows, "https://t.example").split("\r\n")).toEqual([
      "paid_at_utc,region,currency,amount,type,status,counts_toward_rank,listing,listing_page,ledger_ref",
      '2026-12-01T06:00:00.000Z,in,INR,199.00,new,succeeded,yes,"Acme, Inc.",https://t.example/p/acme-com,abc123def456',
      "2026-12-01T05:00:00.000Z,global,USD,5.00,raise,refunded,no,Hidden listing,,",
      "",
    ]);
  });
});

describe("click helpers", () => {
  it("UTC day maths across month and year ends", () => {
    expect(utcDay(new Date("2026-12-31T23:59:59Z"))).toBe("2026-12-31");
    expect(utcDay(new Date("2027-01-01T04:00:00+05:30"))).toBe("2026-12-31");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("credits untagged clicks only to a listing's only region", () => {
    const c = { d7: 0, d30: 0, all: 6, byRegion: { in: 4, unknown: 2 } };
    expect(regionClicks(c, "in", true)).toBe(6);
    expect(regionClicks(c, "in", false)).toBe(4);
    expect(regionClicks(undefined, "in", true)).toBe(0);
    expect(costPerClick(1000, c, "in", true)).toBe(166.67);
  });
  it("formats CPC and click counts", () => {
    expect(cpc(2.4, "in")).toBe("₹2.40");
    expect(cpc(891.67, "in")).toBe("₹892");
    expect(cpc(0.5, "global")).toBe("$0.50");
    expect(compactCount(999)).toBe("999");
    expect(compactCount(1204)).toBe("1.2K");
  });
});

describe("SEO helpers", () => {
  it("JSON-LD can't break out of its script tag", () => {
    const s = jsonLdString({ name: "</script><script>alert(1)</script>", x: `a${String.fromCharCode(0x2028)}b` });
    expect(s).not.toContain("</script>");
    expect(s).toContain("\\u003c/script>");
    expect(s).toContain("\\u2028");
    expect(JSON.parse(s).name).toBe("</script><script>alert(1)</script>");
  });
  it("page metadata sets canonical + OG, without doubling the brand", () => {
    const m = pageMeta({ title: "Global leaderboard", description: "d", path: "/global" });
    expect(m).toMatchObject({ title: "Global leaderboard", alternates: { canonical: "/global" }, openGraph: { title: "Global leaderboard · TopSpot", url: "/global" } });
    const b = pageMeta({ title: "Acme is #1 on TopSpot India", description: "d", path: "/p/acme" });
    expect(b.title).toEqual({ absolute: "Acme is #1 on TopSpot India" });
    expect(b.openGraph?.title).toBe("Acme is #1 on TopSpot India");
  });
  it("llms.txt lists rules and the top listings with escaped titles", () => {
    const txt = llmsText(
      "https://t.example",
      { in: [{ rank: 1, slug: "acme", title: "Acme [beta]", tagline: "Fast\ninvoices", totalUnits: 1000 }], global: [] },
      new Date("2026-12-01T00:00:00Z"),
    );
    expect(txt).toMatch(/^# TopSpot\n\n> /);
    expect(txt).toContain("- India: listing from ₹199");
    expect(txt).toContain("1. [Acme \\[beta\\]](https://t.example/p/acme): ₹1,000 total — Fast invoices");
    expect(txt).toContain("## Global board — top 0\n\n- (no listings yet)");
  });
});

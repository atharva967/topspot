import { describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import type { ListingIdentity } from "@/server/listings/identity";
import type { ListingMetadata } from "@/server/listings/metadata";
import { makeWebRiskCheck, moderateListing, webRiskUrl } from "@/server/listings/moderation";

/** fetch stub that records the URL it was called with and answers with a fixed status/body. */
function stubFetch(status: number, body: unknown) {
  const calls: string[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}

// moderateListing only needs the banned-hosts lookup from the DB: an empty result is "not banned".
const noBannedHosts = { select: () => ({ from: () => ({ where: async () => [] }) }) } as unknown as Db;
const site: ListingIdentity = { key: "web:shop.example", kind: "web", url: "https://shop.example/", display: "shop.example" };
const meta: ListingMetadata = { title: "Shop", tagline: "Nice things", description: null, logoUrl: null, ogImageUrl: null, textSample: "hello" };

describe("Google Web Risk link check", () => {
  it("builds a uris:search lookup with every threat type, the encoded URL and the key", () => {
    const u = new URL(webRiskUrl("k e y", "https://a.example/x?y=1"));
    expect(u.origin + u.pathname).toBe("https://webrisk.googleapis.com/v1/uris:search");
    expect(u.searchParams.getAll("threatTypes")).toEqual(["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]);
    expect(u.searchParams.get("uri")).toBe("https://a.example/x?y=1");
    expect(u.searchParams.get("key")).toBe("k e y");
  });

  it("is off without a key", () => {
    expect(makeWebRiskCheck(undefined)).toBeNull();
    expect(makeWebRiskCheck("")).toBeNull();
  });

  it("an empty answer {} means safe; a threat answer means flagged", async () => {
    expect(await makeWebRiskCheck("key", stubFetch(200, {}).impl)!("https://ok.example/")).toBe(false);
    const flagged = stubFetch(200, { threat: { threatTypes: ["MALWARE"], expireTime: "2030-01-01T00:00:00Z" } });
    expect(await makeWebRiskCheck("key", flagged.impl)!("https://bad.example/")).toBe(true);
    expect(flagged.calls[0]).toContain("webrisk.googleapis.com");
  });

  it("an error answer (bad key, API off) throws instead of calling the link safe", async () => {
    await expect(makeWebRiskCheck("key", stubFetch(403, { error: { message: "denied" } }).impl)!("https://x.example/")).rejects.toThrow("web risk 403");
  });

  it("moderation: flagged link is rejected, clean link passes, Google down sends it to review", async () => {
    const flagged = await moderateListing(noBannedHosts, site, meta, { safeBrowsing: async () => true });
    expect(flagged.verdict).toBe("reject");
    expect(flagged.checks.safeBrowsing).toBe("threat");

    const clean = await moderateListing(noBannedHosts, site, meta, { safeBrowsing: async () => false });
    expect(clean.verdict).toBe("ok");
    expect(clean.checks.safeBrowsing).toBe("clean");

    const down = await moderateListing(noBannedHosts, site, meta, {
      safeBrowsing: async () => {
        throw new Error("web risk 503");
      },
    });
    expect(down.verdict).toBe("review");
    expect(down.checks.safeBrowsing).toBe("error");

    const off = await moderateListing(noBannedHosts, site, meta, { safeBrowsing: null });
    expect(off.verdict).toBe("ok");
    expect(off.checks.safeBrowsing).toBe("skipped");
  });

  it("social handles are not sent to Google (only website links are)", async () => {
    let called = false;
    const handle: ListingIdentity = { key: "x:acme", kind: "x", url: "https://x.com/acme", display: "@acme" };
    await moderateListing(noBannedHosts, handle, meta, {
      safeBrowsing: async () => {
        called = true;
        return false;
      },
    });
    expect(called).toBe(false);
  });
});

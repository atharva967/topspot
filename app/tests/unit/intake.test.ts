import { describe, expect, it } from "vitest";
import { mapDodoEvent } from "@/server/payments/dodo-events";
import { cleanText, parseHtmlMetadata } from "@/server/listings/metadata";
import { hostChain } from "@/server/listings/moderation";
import { assertPublicUrl, isPrivateIp, safeFetch, UnsafeUrlError } from "@/server/net/safe-fetch";

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "not-an-ip"])(
    "%s is blocked",
    (ip) => expect(isPrivateIp(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "104.16.0.1", "2606:4700::1111"])("%s is public", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("assertPublicUrl / safeFetch", () => {
  const resolver = (map: Record<string, string[]>) => async (h: string) => map[h] ?? [];

  it("blocks hosts that resolve to private addresses, odd ports and IP literals", async () => {
    const r = resolver({ "evil.example.com": ["127.0.0.1"], "ok.example.com": ["93.184.216.34"] });
    await expect(assertPublicUrl(new URL("https://evil.example.com"), r)).rejects.toThrow(UnsafeUrlError);
    await expect(assertPublicUrl(new URL("https://ok.example.com:8080"), r)).rejects.toThrow(UnsafeUrlError);
    await expect(assertPublicUrl(new URL("http://169.254.169.254/latest"), r)).rejects.toThrow(UnsafeUrlError);
    await expect(assertPublicUrl(new URL("https://nowhere.example.com"), r)).rejects.toThrow(UnsafeUrlError);
    await expect(assertPublicUrl(new URL("https://ok.example.com"), r)).resolves.toBeUndefined();
  });

  it("re-checks every redirect hop (blocks redirect to the cloud metadata endpoint)", async () => {
    const r = resolver({ "short.example.com": ["93.184.216.34"], "inner.example.com": ["10.0.0.5"] });
    const fetchImpl = (async () => new Response(null, { status: 302, headers: { location: "https://inner.example.com/" } })) as unknown as typeof fetch;
    await expect(safeFetch("https://short.example.com/x", { resolve: r, fetchImpl })).rejects.toThrow(/private/);
  });

  it("follows public redirects and caps the body", async () => {
    const r = resolver({ "a.example.com": ["93.184.216.34"], "b.example.com": ["93.184.216.35"] });
    let calls = 0;
    const fetchImpl = (async (url: URL) => {
      calls++;
      if (url.hostname === "a.example.com") return new Response(null, { status: 301, headers: { location: "https://b.example.com/final" } });
      return new Response("x".repeat(5000), { status: 200, headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const res = await safeFetch("https://a.example.com/", { resolve: r, fetchImpl, maxBytes: 100 });
    expect(res).toMatchObject({ finalUrl: "https://b.example.com/final", status: 200, redirects: 1 });
    expect(res.body.length).toBe(100);
    expect(calls).toBe(2);
  });
});

describe("parseHtmlMetadata", () => {
  const html = `<!doctype html><html><head>
    <title>Acme – fallback title</title>
    <meta property="og:title" content="Acme: AI invoices &amp; GST for Indian SMBs">
    <meta name="description" content="Send GST-ready invoices in 10 seconds.">
    <meta property="og:image" content="/og.png">
    <link rel="icon" href="/favicon-32.png" sizes="32x32">
    <link rel="apple-touch-icon" href="https://cdn.acme.in/apple.png" sizes="180x180">
    <script>var x = "<meta name='description' content='nope'>"</script>
  </head><body><h1>Hello</h1><script>evil()</script><p>Invoices made easy</p></body></html>`;

  it("prefers og tags, decodes entities and resolves relative URLs", () => {
    const m = parseHtmlMetadata(html, "https://acme.in/pricing", "acme.in");
    expect(m.title).toBe("Acme: AI invoices & GST for Indian SMBs");
    expect(m.tagline).toBe("Send GST-ready invoices in 10 seconds.");
    expect(m.ogImageUrl).toBe("https://acme.in/og.png");
    expect(m.logoUrl).toBe("https://cdn.acme.in/apple.png");
    expect(m.textSample).toContain("Invoices made easy");
    expect(m.textSample).not.toContain("evil");
  });

  it("falls back gracefully on empty pages", () => {
    const m = parseHtmlMetadata("<html></html>", "https://x.dev/", "x.dev");
    expect(m).toMatchObject({ title: "x.dev", tagline: null, logoUrl: "https://x.dev/favicon.ico" });
  });

  it("cleanText strips tags, control and bidi characters, and truncates", () => {
    expect(cleanText("  <b>Hi</b>‮ there\u0000  ", 50)).toBe("Hi there");
    expect(cleanText("a".repeat(100), 10)).toBe(`${"a".repeat(9)}…`);
    expect(cleanText("javascript:<script>alert(1)</script>", 100)).toBe("javascript: alert(1)");
  });
});

describe("moderation helpers", () => {
  it("hostChain lists the host and parent domains", () => {
    expect(hostChain("https://www.app.scam.co.in/x")).toEqual(["app.scam.co.in", "scam.co.in", "co.in"]);
  });
});

describe("Dodo event mapping", () => {
  it("maps payment, refund and dispute events", () => {
    const succeeded = mapDodoEvent("e1", {
      type: "payment.succeeded",
      data: { payment_id: "pay_1", checkout_session_id: "cs_1", total_amount: 49_900, currency: "INR", metadata: { paymentId: "abc" } },
    });
    expect(succeeded).toMatchObject({ type: "payment.succeeded", providerPaymentId: "pay_1", checkoutId: "cs_1", paymentId: "abc", totalAmountMinor: 49_900 });
    expect(mapDodoEvent("e2", { type: "dispute.accepted", data: { payment_id: "pay_1", dispute_id: "d1" } })).toMatchObject({ type: "dispute.lost" });
    expect(mapDodoEvent("e3", { type: "payment.cancelled", data: { payment_id: "pay_2", metadata: {} } })).toMatchObject({ type: "payment.failed" });
    expect(mapDodoEvent("e4", { type: "subscription.active", data: {} })).toMatchObject({ type: "ignored" });
    expect(() => mapDodoEvent("e5", { type: "payment.succeeded", data: {} })).toThrow();
  });
});

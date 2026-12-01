import { describe, expect, it } from "vitest";
import { isShortenerError, parseListingInput, slugForKey } from "@/server/listings/identity";

const key = (input: string) => {
  const r = parseListingInput(input);
  if (!r.ok) throw new Error(`${input} → ${r.code}`);
  return r.identity.key;
};
const code = (input: string) => {
  const r = parseListingInput(input);
  return r.ok ? "OK" : r.code;
};

describe("websites", () => {
  it.each([
    ["acme.com", "web:acme.com"],
    ["ACME.com", "web:acme.com"],
    ["https://www.acme.com/", "web:acme.com"],
    ["http://acme.com/pricing?utm_source=x#top", "web:acme.com"],
    ["  https://acme.com  ", "web:acme.com"],
    ["app.acme.com", "web:app.acme.com"],
    ["acme.vercel.app", "web:acme.vercel.app"],
    ["https://acme.co.in/", "web:acme.co.in"],
    ["medium.com/@acme/some-post", "web:medium.com/@acme"],
  ])("%s → %s", (input, expected) => expect(key(input)).toBe(expected));

  it("keeps the path but drops tracking params in the outbound URL", () => {
    const r = parseListingInput("https://www.acme.com/pricing/?ref=abc&utm_source=x");
    expect(r.ok && r.identity.url).toBe("https://acme.com/pricing");
    expect(r.ok && r.identity.display).toBe("acme.com");
  });
});

describe("social handles and platforms", () => {
  it.each([
    ["@Acme_HQ", "x:acme_hq"],
    ["https://x.com/Acme_HQ", "x:acme_hq"],
    ["twitter.com/acme_hq/", "x:acme_hq"],
    ["https://mobile.twitter.com/acme", "x:acme"],
    ["instagram.com/Acme.Store", "ig:acme.store"],
    ["https://www.linkedin.com/company/acme-labs/", "li:company/acme-labs"],
    ["linkedin.com/in/Jane-Doe", "li:in/jane-doe"],
    ["https://www.youtube.com/@AcmeTV", "yt:acmetv"],
    ["https://apps.apple.com/in/app/acme/id1234567890", "ios:1234567890"],
    ["https://play.google.com/store/apps/details?id=com.acme.app&hl=en_IN", "android:com.acme.app"],
    ["https://github.com/Acme/Rocket.git", "gh:acme/rocket"],
    ["github.com/acme", "gh:acme"],
  ])("%s → %s", (input, expected) => expect(key(input)).toBe(expected));

  it("canonical X url keeps the original casing for display", () => {
    const r = parseListingInput("@Acme_HQ");
    expect(r.ok && r.identity).toMatchObject({ url: "https://x.com/Acme_HQ", display: "@Acme_HQ" });
  });
});

describe("rejections", () => {
  it.each([
    ["", "EMPTY"],
    ["   ", "EMPTY"],
    ["ftp://acme.com", "UNSUPPORTED_PROTOCOL"],
    ["javascript:alert(1)", "INVALID_URL"],
    ["http://localhost:3000", "IP_OR_LOCAL"],
    ["http://192.168.1.10", "IP_OR_LOCAL"],
    ["http://[::1]/", "IP_OR_LOCAL"],
    ["intranet", "IP_OR_LOCAL"],
    ["printer.local", "IP_OR_LOCAL"],
    ["https://user:pass@acme.com", "INVALID_URL"],
    ["https://t.me/acmegroup", "CHAT_LINK"],
    ["https://chat.whatsapp.com/abc", "CHAT_LINK"],
    ["discord.gg/abc", "CHAT_LINK"],
    ["https://wa.me/919999999999", "CHAT_LINK"],
    ["@this_handle_is_way_too_long", "INVALID_HANDLE"],
    ["x.com/home", "INVALID_HANDLE"],
    ["x.com/acme/status/123", "UNSUPPORTED_PAGE"],
    ["instagram.com/p/abc123", "UNSUPPORTED_PAGE"],
    ["youtube.com/watch?v=abc", "UNSUPPORTED_PAGE"],
    ["apps.apple.com/in/app/acme", "UNSUPPORTED_PAGE"],
    ["linkedin.com/feed", "UNSUPPORTED_PAGE"],
  ])("%j → %s", (input, expected) => expect(code(input)).toBe(expected));

  it("rejects absurdly long input", () => {
    expect(code(`https://acme.com/${"a".repeat(3000)}`)).toBe("TOO_LONG");
  });

  it("asks for shortener resolution instead of listing the short link", () => {
    const r = parseListingInput("https://bit.ly/3abcd");
    expect(isShortenerError(r)).toBe(true);
    expect(!r.ok && r.resolveUrl).toBe("https://bit.ly/3abcd");
  });
});

describe("slugForKey", () => {
  it.each([
    ["web:acme.com", "acme-com"],
    ["web:medium.com/@acme", "medium-com-acme"],
    ["x:acme_hq", "x-acme-hq"],
    ["gh:acme/rocket", "gh-acme-rocket"],
    ["ios:1234567890", "ios-1234567890"],
    ["li:company/acme-labs", "li-company-acme-labs"],
  ])("%s → %s", (k, slug) => expect(slugForKey(k)).toBe(slug));
});

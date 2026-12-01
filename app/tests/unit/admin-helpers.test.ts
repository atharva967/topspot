import { describe, expect, it } from "vitest";
import { adminState, isAdmin, parseAdminEmails } from "@/server/admin/access";
import { normalizeHost } from "@/server/admin/moderation";
import { base32Decode, base32Encode, decryptSecret, encryptSecret, otpauthUri, totpCode, totpStep, verifyTotp } from "@/server/auth/totp";
import { safeNextPath } from "@/server/auth/magic-link";
import { mergeRules } from "@/server/config/region-rules";

// RFC 6238 appendix B: ASCII secret "12345678901234567890", SHA-1. 6-digit codes are the last 6 of the 8-digit vectors.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP", () => {
  it("base32 round-trips", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(RFC_SECRET).toString()).toBe("12345678901234567890");
    expect(base32Decode("gezd gnbv-gy3t")).toEqual(base32Decode("GEZDGNBVGY3T"));
    expect(() => base32Decode("01!")).toThrow();
  });
  it("matches the RFC 6238 test vectors", () => {
    expect(totpCode(RFC_SECRET, totpStep(59_000))).toBe("287082");
    expect(totpCode(RFC_SECRET, totpStep(1_111_111_109_000))).toBe("081804");
    expect(totpCode(RFC_SECRET, totpStep(1_234_567_890_000))).toBe("005924");
    expect(totpCode(RFC_SECRET, totpStep(2_000_000_000_000))).toBe("279037");
  });
  it("accepts ±1 window, refuses replays and junk", () => {
    const now = 1_234_567_890_000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET, "005924", now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "005924", now, step)).toBeNull(); // already used
    expect(verifyTotp(RFC_SECRET, "005 924", now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBeNull();
  });
  it("encrypts secrets at rest and detects tampering / wrong key", () => {
    const enc = encryptSecret(RFC_SECRET, "k1");
    expect(enc).not.toContain(RFC_SECRET);
    expect(decryptSecret(enc, "k1")).toBe(RFC_SECRET);
    expect(() => decryptSecret(enc, "k2")).toThrow();
    const parts = enc.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(() => decryptSecret(parts.join("."), "k1")).toThrow();
  });
  it("builds an otpauth URI for authenticator apps", () => {
    expect(otpauthUri("ABC", "a+b@x.com")).toBe("otpauth://totp/TopSpot%3Aa%2Bb%40x.com?secret=ABC&issuer=TopSpot&algorithm=SHA1&digits=6&period=30");
  });
});

describe("admin access helpers", () => {
  const admins = parseAdminEmails(" A@x.com ; b@y.com,not-an-email ");
  const base = { id: "u", sessionId: "s", role: "owner", totpEnabled: true, mfaAt: new Date("2026-01-01T00:00:00Z") };
  it("parses the admin list and checks role or email", () => {
    expect([...admins]).toEqual(["a@x.com", "b@y.com"]);
    expect(isAdmin({ email: "A@X.com", role: "owner" }, admins)).toBe(true);
    expect(isAdmin({ email: "c@z.com", role: "admin" }, admins)).toBe(true);
    expect(isAdmin({ email: "c@z.com", role: "owner" }, admins)).toBe(false);
  });
  it("needs setup, then a code every 12 hours", () => {
    const now = new Date("2026-01-01T11:00:00Z");
    expect(adminState({ ...base, email: "c@z.com" }, admins, now)).toBe("not_admin");
    expect(adminState({ ...base, email: "a@x.com", totpEnabled: false }, admins, now)).toBe("needs_setup");
    expect(adminState({ ...base, email: "a@x.com", mfaAt: null }, admins, now)).toBe("needs_code");
    expect(adminState({ ...base, email: "a@x.com" }, admins, now)).toBe("ok");
    expect(adminState({ ...base, email: "a@x.com" }, admins, new Date("2026-01-01T12:00:01Z"))).toBe("needs_code");
  });
  it("login links may return to /dashboard or /admin only", () => {
    expect(safeNextPath("/admin/moderation")).toBe("/admin/moderation");
    expect(safeNextPath("/admin")).toBe("/admin");
    expect(safeNextPath("/administrator")).toBe("/dashboard");
    expect(safeNextPath("//evil.com/admin")).toBe("/dashboard");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
  });
  it("normalises hosts for the ban list", () => {
    expect(normalizeHost("https://www.Scam.com/x?y")).toBe("scam.com");
    expect(normalizeHost("shop.scam.co.in")).toBe("shop.scam.co.in");
    expect(normalizeHost("localhost")).toBeNull();
    expect(normalizeHost("1.2.3.4")).toBeNull();
    expect(normalizeHost("bad host.com")).toBeNull();
  });
  it("merges stored rules over code defaults, ignoring junk", () => {
    expect(mergeRules("in", { minBidUnits: 299, cities: ["x"] }).minBidUnits).toBe(299);
    expect(mergeRules("in", { minBidUnits: 299 }).cities.length).toBeGreaterThan(0);
    expect(mergeRules("in", { minBidUnits: "lots" }).minBidUnits).toBe(199);
    expect(mergeRules("global", null).minBidUnits).toBe(5);
  });
});

/**
 * Signed links for emails (techspec §8): retake + unsubscribe.
 * token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, secret))
 * Retake links carry no price — the claim page always recomputes the live price.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const RETAKE_TTL_MS = 72 * 60 * 60 * 1000;

export type LinkPayload =
  | { k: "retake"; l: string; b: string; r: number; exp: number }
  | { k: "unsub"; s: string; exp: number };

const b64 = (buf: Buffer | string) => Buffer.from(buf).toString("base64url");

function mac(body: string, secret: string): string {
  return b64(createHmac("sha256", secret).update(body).digest());
}

export function signLink(payload: LinkPayload, secret: string): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${mac(body, secret)}`;
}

export type VerifyResult<K extends LinkPayload["k"]> =
  | { ok: true; payload: Extract<LinkPayload, { k: K }> }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "wrong_kind" };

export function verifyLink<K extends LinkPayload["k"]>(token: string, kind: K, secret: string, now = Date.now()): VerifyResult<K> {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined || token.length > 2000) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(mac(body, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "bad_signature" };
  let payload: LinkPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (payload.k !== kind) return { ok: false, reason: "wrong_kind" };
  if (typeof payload.exp !== "number" || payload.exp < now) return { ok: false, reason: "expired" };
  return { ok: true, payload: payload as Extract<LinkPayload, { k: K }> };
}

export function retakeLink(appUrl: string, secret: string, p: { listingId: string; boardKey: string; rank: number }, now = Date.now()): string {
  const t = signLink({ k: "retake", l: p.listingId, b: p.boardKey, r: p.rank, exp: now + RETAKE_TTL_MS }, secret);
  return `${appUrl}/claim?t=${t}`;
}

/** Unsubscribe links stay valid for a year (law requires them to keep working). */
export function unsubscribeLink(appUrl: string, secret: string, subscriptionId: string, now = Date.now()): string {
  const t = signLink({ k: "unsub", s: subscriptionId, exp: now + 365 * 86_400_000 }, secret);
  return `${appUrl}/alerts/unsubscribe?t=${t}`;
}

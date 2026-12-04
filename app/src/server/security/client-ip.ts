/**
 * The caller's network identity for abuse limits (security audit issue 15).
 *
 * On Vercel, `x-real-ip` and `x-forwarded-for` are written by the platform (a client-sent X-Forwarded-For is
 * overwritten), so `x-real-ip` is read first. Values that aren't valid IP addresses are ignored, so an empty
 * or junk header can never switch a limit off: callers without a usable IP share one "unknown" bucket.
 * IPv6 callers are grouped by their /64 network, because one home or server usually controls a whole /64.
 */
import { isIP } from "node:net";

export function clientIp(h: Headers): string | null {
  const real = h.get("x-real-ip")?.trim();
  if (real && isIP(real)) return real;
  for (const part of (h.get("x-forwarded-for") ?? "").split(",")) {
    const p = part.trim();
    if (isIP(p)) return p;
  }
  return null;
}

/** IPv4 address, IPv6 /64 network, or "unknown". */
export function clientKey(h: Headers): string {
  const ip = clientIp(h);
  if (!ip) return "unknown";
  return isIP(ip) === 6 ? ipv6Network(ip) : ip;
}

export function ipv6Network(ip: string): string {
  const lower = ip.toLowerCase().split("%")[0];
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return mapped[1];
  const [head, tail] = lower.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = lower.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

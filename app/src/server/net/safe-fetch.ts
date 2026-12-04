/**
 * Outbound HTTP for user-supplied URLs, hardened against SSRF (techspec.md §6.1, §13):
 *  - http/https only, no credentials, standard ports only
 *  - DNS-resolves every hop and blocks private / loopback / link-local / reserved addresses
 *  - follows redirects manually (max 5), each hop re-validated
 *  - timeout + response-size cap (on decompressed bytes)
 *  - the connection goes to the exact address that passed the check (no DNS rebinding, audit issue 12)
 */
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { pipeline, Readable } from "node:stream";
import zlib from "node:zlib";

export class UnsafeUrlError extends Error {}

export type Resolver = (host: string) => Promise<string[]>;

const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKS: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const n = v4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (v4ToInt(base) & mask);
    });
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateIp(mapped[1]);
    if (lower === "::" || lower === "::1") return true;
    const first = parseInt(lower.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:")) return true;
    return false;
  }
  return true; // not an IP at all → treat as unsafe
}

export async function assertPublicUrl(url: URL, resolve: Resolver = defaultResolver): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError("protocol not allowed");
  if (url.username || url.password) throw new UnsafeUrlError("credentials not allowed");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError("non-standard port");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) throw new UnsafeUrlError("IP literals not allowed");
  let addrs: string[];
  try {
    addrs = await resolve(host);
  } catch {
    throw new UnsafeUrlError("domain does not resolve");
  }
  if (addrs.length === 0 || addrs.some(isPrivateIp)) throw new UnsafeUrlError("domain resolves to a private address");
}

/**
 * The default transport: Node http/https whose connect-time DNS lookup resolves the host, refuses private
 * addresses and gives the socket exactly the address it checked. The check and the connection share one DNS
 * answer, so a domain that answers "public" to the check and "private" to the connect can't reach internal
 * services. TLS still verifies the certificate against the hostname. (Global fetch resolves the name a second
 * time on its own, which is what made rebinding possible.)
 */
export function makePinnedFetch(resolve: Resolver = defaultResolver, isBlocked: (ip: string) => boolean = isPrivateIp): typeof fetch {
  const pinnedLookup: LookupFunction = (hostname, options, cb) => {
    const fail = (msg: string) => cb(new UnsafeUrlError(msg) as NodeJS.ErrnoException, "", 4);
    resolve(hostname).then(
      (addrs) => {
        if (addrs.length === 0 || addrs.some(isBlocked)) return fail("domain resolves to a private address");
        const address = addrs[0];
        const family = isIP(address);
        if (options.all) cb(null, [{ address, family }]);
        else cb(null, address, family);
      },
      () => fail("domain does not resolve"),
    );
  };

  return ((input: string | URL, init: RequestInit = {}) =>
    new Promise<Response>((done, reject) => {
      const url = new URL(String(input));
      const lib = url.protocol === "https:" ? https : http;
      const method = init.method ?? "GET";
      const req = lib.request(
        url,
        {
          method,
          headers: { ...(init.headers as Record<string, string> | undefined), "accept-encoding": "gzip, deflate, br" },
          lookup: pinnedLookup,
          agent: false,
          signal: init.signal ?? undefined,
        },
        (res) => {
          const status = res.statusCode ?? 502;
          const headers = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v === undefined) continue;
            try {
              headers.set(k, Array.isArray(v) ? v.join(", ") : v);
            } catch {
              /* header value a Fetch Headers object refuses: skip it */
            }
          }
          const noBody = method === "HEAD" || status === 204 || status === 205 || status === 304;
          if (noBody) {
            res.resume();
            return done(new Response(null, { status, headers }));
          }
          const enc = String(res.headers["content-encoding"] ?? "").trim().toLowerCase();
          const decoder =
            enc === "gzip" || enc === "x-gzip"
              ? zlib.createGunzip()
              : enc === "deflate"
                ? zlib.createInflate()
                : enc === "br"
                  ? zlib.createBrotliDecompress()
                  : null;
          const stream: Readable = decoder ? pipeline(res, decoder, () => {}) : res;
          const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
          done(new Response(body, { status: status >= 200 && status <= 599 ? status : 502, headers }));
        },
      );
      req.on("error", reject);
      req.end();
    })) as typeof fetch;
}

export interface SafeFetchOptions {
  method?: "GET" | "HEAD";
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
  resolve?: Resolver;
  fetchImpl?: typeof fetch;
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  redirects: number;
}

export const USER_AGENT = "TopSpotBot/1.0 (+https://topspot.example/bot)";

export async function safeFetch(input: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { method = "GET", timeoutMs = 4000, maxBytes = 1_000_000, maxRedirects = 5, resolve } = opts;
  // Tests inject fetchImpl; real requests use the pinned transport.
  const fetchImpl = opts.fetchImpl ?? makePinnedFetch(resolve ?? defaultResolver);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = new URL(input);
    for (let hop = 0; ; hop++) {
      await assertPublicUrl(url, resolve);
      const res = await fetchImpl(url, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": USER_AGENT, accept: opts.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        if (hop >= maxRedirects) throw new UnsafeUrlError("too many redirects");
        url = new URL(res.headers.get("location")!, url);
        await res.body?.cancel().catch(() => {});
        continue;
      }
      const body = method === "HEAD" ? "" : await readCapped(res, maxBytes);
      return { finalUrl: url.toString(), status: res.status, contentType: res.headers.get("content-type") ?? "", body, redirects: hop };
    }
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks).subarray(0, maxBytes));
}

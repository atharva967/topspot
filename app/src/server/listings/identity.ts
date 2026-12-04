/**
 * Listing identity normalization. Source: techspec.md §6.1.
 * Pure parsing only — shortener resolution (network) lives in resolve.ts (step 2) and
 * feeds its final URL back through `parseListingInput`.
 *
 * One identity key = one listing: `web:acme.com`, `x:acme`, `ios:123`, `android:com.acme`,
 * `gh:acme/repo`, `ig:acme`, `li:company/acme`, `yt:acme`.
 */

export type ListingKind = "web" | "x" | "instagram" | "linkedin" | "youtube" | "ios" | "android" | "github";

export interface ListingIdentity {
  key: string;
  kind: ListingKind;
  /** Canonical outbound URL (https, no query/fragment). */
  url: string;
  /** Short label for UI, e.g. "acme.com" or "@acme". */
  display: string;
}

export type IdentityErrorCode =
  | "EMPTY"
  | "TOO_LONG"
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "IP_OR_LOCAL"
  | "CHAT_LINK"
  | "INVALID_HANDLE"
  | "UNSUPPORTED_PAGE"
  | "SHORTENER";

export type IdentityResult =
  | { ok: true; identity: ListingIdentity }
  | { ok: false; code: IdentityErrorCode; message: string; resolveUrl?: string };

const MAX_INPUT = 2048;

/** Chat / invite links are not allowed (prd F-11). */
const CHAT_HOSTS = [
  "t.me",
  "telegram.me",
  "telegram.dog",
  "wa.me",
  "chat.whatsapp.com",
  "whatsapp.com",
  "discord.gg",
  "discord.com",
  "discordapp.com",
  "m.me",
  "messenger.com",
  "signal.group",
  "signal.me",
  "line.me",
  "kik.me",
];

/** Link shorteners — must be resolved to their final URL first. */
const SHORTENERS = [
  "bit.ly",
  "t.co",
  "tinyurl.com",
  "lnkd.in",
  "goo.gl",
  "rebrand.ly",
  "ow.ly",
  "buff.ly",
  "is.gd",
  "cutt.ly",
  "shorturl.at",
  "rb.gy",
  "tiny.cc",
  "bl.ink",
  "s.id",
  "dub.sh",
  "dub.co",
  "short.io",
  "linktr.ee/s",
];

/** Hosts where the first path segment is the product (`medium.com/@acme`). */
const PATH_HOSTS = new Set(["medium.com", "substack.com", "linktr.ee", "beacons.ai", "bento.me", "gumroad.com"]);

const X_HOSTS = new Set(["x.com", "twitter.com"]);
const X_RESERVED = new Set([
  "home", "i", "intent", "share", "search", "explore", "hashtag", "settings", "messages",
  "notifications", "login", "signup", "tos", "privacy", "compose", "jobs",
]);
const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const IG_HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const IG_RESERVED = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "direct", "tv"]);
const YT_HANDLE = /^[A-Za-z0-9._-]{3,30}$/;
const LI_SLUG = /^[A-Za-z0-9-_%.]{2,100}$/;

function fail(code: IdentityErrorCode, message: string, extra: { resolveUrl?: string } = {}): IdentityResult {
  return { ok: false, code, message, ...extra };
}

function ok(identity: ListingIdentity): IdentityResult {
  return { ok: true, identity };
}

function hostMatches(host: string, list: readonly string[]): boolean {
  return list.some((h) => host === h || host.endsWith(`.${h}`));
}

function isIpOrLocal(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true; // IPv4
  if (host.startsWith("[") || host.includes(":")) return true; // IPv6 literal
  if (!host.includes(".")) return true; // intranet names
  return /\.(local|internal|lan|home|corp|onion|test|invalid|example)$/.test(host);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function stripTrailingSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : "";
}

function socialFromHandle(raw: string): IdentityResult {
  const handle = raw.replace(/^@/, "");
  if (!X_HANDLE.test(handle) || X_RESERVED.has(handle.toLowerCase())) {
    return fail("INVALID_HANDLE", "That doesn't look like a valid X handle.");
  }
  const lower = handle.toLowerCase();
  return ok({ key: `x:${lower}`, kind: "x", url: `https://x.com/${handle}`, display: `@${handle}` });
}

/**
 * Parses what a user pasted into the claim box.
 * Accepts: `acme.com`, `https://www.acme.com/pricing?ref=x`, `@acme`, `x.com/acme`,
 * App Store / Play Store / GitHub / Instagram / LinkedIn / YouTube links.
 */
export function parseListingInput(input: string): IdentityResult {
  const raw = input.trim().replace(/[​-‍﻿]/g, "");
  if (!raw) return fail("EMPTY", "Paste a website, app link or @handle.");
  if (raw.length > MAX_INPUT) return fail("TOO_LONG", "That link is too long.");

  if (/^@[A-Za-z0-9_]+$/.test(raw)) return socialFromHandle(raw);

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return fail("INVALID_URL", "That doesn't look like a valid link.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return fail("UNSUPPORTED_PROTOCOL", "Only web links (http/https) can be listed.");
  }
  if (u.username || u.password) return fail("INVALID_URL", "Links with credentials are not allowed.");

  // Strip every trailing dot ("evil.com.." is the same site as "evil.com") and refuse empty labels,
  // so one site can't get a second identity that dodges bans and removed-listing blocks.
  let host = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host || host.split(".").some((label) => label === "")) return fail("INVALID_URL", "That doesn't look like a valid domain.");
  if (isIpOrLocal(host)) return fail("IP_OR_LOCAL", "Use a public domain name, not an IP or local address.");
  if (!/^[a-z0-9.-]+$/.test(host) && !host.startsWith("xn--")) {
    // URL() already punycodes IDNs, so anything else is junk
    return fail("INVALID_URL", "That doesn't look like a valid domain.");
  }

  const segments = u.pathname.split("/").filter(Boolean).map(safeDecode);
  const bareHost = host.replace(/^(www|m|mobile)\./, "");

  if (hostMatches(bareHost, CHAT_HOSTS)) {
    return fail("CHAT_LINK", "Chat and invite links (Telegram, WhatsApp, Discord…) can't be listed.");
  }
  if (SHORTENERS.some((s) => (s.includes("/") ? `${bareHost}${u.pathname}`.startsWith(s) : bareHost === s))) {
    return fail("SHORTENER", "Short links are resolved to where they point.", { resolveUrl: u.toString() });
  }

  // --- X / Twitter
  if (X_HOSTS.has(bareHost)) {
    const h = segments[0];
    if (!h || segments.length > 1) return fail("UNSUPPORTED_PAGE", "Use an X profile link, like x.com/yourhandle.");
    return socialFromHandle(h);
  }

  // --- Instagram
  if (bareHost === "instagram.com") {
    const h = segments[0];
    if (!h || IG_RESERVED.has(h.toLowerCase()) || !IG_HANDLE.test(h)) {
      return fail("UNSUPPORTED_PAGE", "Use an Instagram profile link, like instagram.com/yourhandle.");
    }
    const lower = h.toLowerCase();
    return ok({ key: `ig:${lower}`, kind: "instagram", url: `https://www.instagram.com/${lower}/`, display: `@${lower} (Instagram)` });
  }

  // --- LinkedIn (company pages and personal profiles)
  if (bareHost === "linkedin.com" || bareHost.endsWith(".linkedin.com")) {
    const [type, slug] = segments;
    if ((type === "company" || type === "in" || type === "school" || type === "showcase") && slug && LI_SLUG.test(slug)) {
      const s = slug.toLowerCase();
      return ok({ key: `li:${type}/${s}`, kind: "linkedin", url: `https://www.linkedin.com/${type}/${s}/`, display: `${s} (LinkedIn)` });
    }
    return fail("UNSUPPORTED_PAGE", "Use a LinkedIn company or profile link.");
  }

  // --- YouTube channels (@handle)
  if (bareHost === "youtube.com") {
    const h = segments[0];
    if (h?.startsWith("@") && YT_HANDLE.test(h.slice(1))) {
      const lower = h.slice(1).toLowerCase();
      return ok({ key: `yt:${lower}`, kind: "youtube", url: `https://www.youtube.com/@${lower}`, display: `@${lower} (YouTube)` });
    }
    return fail("UNSUPPORTED_PAGE", "Use a YouTube channel link, like youtube.com/@yourchannel.");
  }

  // --- App Store
  if (bareHost === "apps.apple.com" || bareHost === "itunes.apple.com") {
    const m = /\/id(\d{5,12})(?:$|\/|\?)/.exec(u.pathname + "/");
    if (!m) return fail("UNSUPPORTED_PAGE", "Use an App Store app link.");
    return ok({ key: `ios:${m[1]}`, kind: "ios", url: `https://apps.apple.com/app/id${m[1]}`, display: `App Store app ${m[1]}` });
  }

  // --- Google Play
  if (bareHost === "play.google.com") {
    const id = u.searchParams.get("id");
    if (!id || !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(id)) {
      return fail("UNSUPPORTED_PAGE", "Use a Google Play app link (…/details?id=com.example.app).");
    }
    return ok({ key: `android:${id}`, kind: "android", url: `https://play.google.com/store/apps/details?id=${id}`, display: id });
  }

  // --- GitHub repos / orgs
  if (bareHost === "github.com") {
    const [owner, repo] = segments;
    if (!owner) return fail("UNSUPPORTED_PAGE", "Use a GitHub repository or organisation link.");
    const path = repo ? `${owner}/${repo.replace(/\.git$/, "")}` : owner;
    const lower = path.toLowerCase();
    return ok({ key: `gh:${lower}`, kind: "github", url: `https://github.com/${path}`, display: `github.com/${path}` });
  }

  // --- Generic websites
  host = host.replace(/^www\./, "");
  const path = stripTrailingSlash(u.pathname);
  const url = `https://${host}${path}`;

  if (PATH_HOSTS.has(host) && segments[0]) {
    const first = segments[0].toLowerCase();
    return ok({ key: `web:${host}/${first}`, kind: "web", url, display: `${host}/${first}` });
  }
  // Keyed by full host, so app.acme.com and acme.vercel.app are their own listings.
  return ok({ key: `web:${host}`, kind: "web", url, display: host });
}

export function isShortenerError(r: IdentityResult): r is Extract<IdentityResult, { ok: false }> & { resolveUrl: string } {
  return !r.ok && r.code === "SHORTENER" && typeof r.resolveUrl === "string";
}

/**
 * URL-safe slug for listing pages: `web:acme.com` → `acme-com`, `x:acme` → `x-acme`,
 * `gh:acme/repo` → `gh-acme-repo`. Uniqueness is enforced in the DB (suffix on collision).
 */
export function slugForKey(key: string): string {
  const [kind, rest = ""] = key.split(/:(.*)/s);
  const body = rest
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return kind === "web" ? body || "listing" : `${kind}-${body}`;
}

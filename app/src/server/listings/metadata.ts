/**
 * Listing metadata: title, tagline, logo, preview image. Source: techspec.md §6.2.
 * Network failures never block a claim — we fall back to the identity's display name.
 */
import type { ListingIdentity } from "./identity";
import { safeFetch, type SafeFetchOptions } from "../net/safe-fetch";

export interface ListingMetadata {
  title: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  ogImageUrl: string | null;
  /** Visible-text sample for moderation (not stored). */
  textSample: string;
}

const MAX_TITLE = 90;
const MAX_TAGLINE = 160;
const MAX_DESC = 500;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** Longest input cleanText looks at; plenty for a title, a description or the 2,000-character text sample. */
const MAX_CLEAN_INPUT = 200_000;

export function cleanText(s: string | null | undefined, max: number): string | null {
  if (!s) return null;
  const decoded = (s.length > MAX_CLEAN_INPUT ? s.slice(0, MAX_CLEAN_INPUT) : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 31 ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
  const out = stripTags(decoded)
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return null;
  return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? null) : null;
}

function absolute(href: string | null, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/*
 * Single-pass HTML scanning (security audit issue 11). Regexes like /<[^>]*>/g backtrack on hostile pages:
 * a million "<" with no ">" costs minutes of CPU. These helpers use indexOf and never rescan the same text,
 * so the work grows in step with the page size.
 */

/** Same result as s.replace(/<[^>]*>/g, " "), in one pass. */
export function stripTags(s: string): string {
  let out = "";
  let i = 0;
  for (;;) {
    const lt = s.indexOf("<", i);
    if (lt < 0) break;
    const gt = s.indexOf(">", lt);
    if (gt < 0) break; // no ">" anywhere after this point, so nothing further is a tag
    out += s.slice(i, lt) + " ";
    i = gt + 1;
  }
  return out + s.slice(i);
}

const isWordChar = (c: number) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95;
const MAX_TAG = 4_000;
const MAX_TAGS = 300;
const MAX_HEAD = 300_000;
const MAX_BODY = 200_000;

/** Every complete `<name …>` tag, like /<name\b[^>]*>/gi. `lower` is `html` lower-cased. */
function findTags(html: string, lower: string, name: string): string[] {
  const out: string[] = [];
  const needle = `<${name}`;
  let from = 0;
  let gt = -1;
  while (out.length < MAX_TAGS) {
    const start = lower.indexOf(needle, from);
    if (start < 0) break;
    // The first ">" after an earlier start is also the first one after this start: reuse it instead of searching again.
    if (gt < start) {
      gt = lower.indexOf(">", start);
      if (gt < 0) break;
    }
    if (!isWordChar(lower.charCodeAt(start + needle.length)) && gt - start < MAX_TAG) out.push(html.slice(start, gt + 1));
    from = start + needle.length;
  }
  return out;
}

/** Text inside the first <title>…</title>. */
function titleText(html: string, lower: string): string | null {
  const start = lower.indexOf("<title");
  if (start < 0) return null;
  const gt = lower.indexOf(">", start);
  if (gt < 0) return null;
  const end = lower.indexOf("</title>", gt + 1);
  return end < 0 ? null : html.slice(gt + 1, end);
}

/** Removes script, style and noscript blocks (like /<(script|style|noscript)[\s\S]*?<\/\1>/gi), in one pass. */
export function stripBlocks(s: string): string {
  const lower = s.toLowerCase();
  const names = ["script", "style", "noscript"];
  const next = names.map(() => -1);
  const done = names.map(() => false);
  let out = "";
  let i = 0;
  for (;;) {
    let best = -1;
    let which = -1;
    for (let k = 0; k < names.length; k++) {
      if (done[k]) continue;
      if (next[k] < i) next[k] = lower.indexOf(`<${names[k]}`, i);
      if (next[k] < 0) {
        done[k] = true;
        continue;
      }
      if (best < 0 || next[k] < best) {
        best = next[k];
        which = k;
      }
    }
    if (best < 0) break;
    const close = lower.indexOf(`</${names[which]}>`, best);
    if (close < 0) {
      done[which] = true; // never closed: left in place, as the regex did
      continue;
    }
    out += s.slice(i, best) + " ";
    i = close + names[which].length + 3;
  }
  return out + s.slice(i);
}

/** Pure HTML → metadata parser (unit-tested). */
export function parseHtmlMetadata(html: string, pageUrl: string, fallbackTitle: string): ListingMetadata {
  const head = html.slice(0, MAX_HEAD);
  const lowerHead = head.toLowerCase();
  const metas = findTags(head, lowerHead, "meta");
  const links = findTags(head, lowerHead, "link");
  const meta = (...keys: string[]) => {
    for (const k of keys) {
      const tag = metas.find((t) => (attr(t, "property") ?? attr(t, "name") ?? "").toLowerCase() === k);
      const v = tag && attr(tag, "content");
      if (v) return v;
    }
    return null;
  };
  const titleTag = titleText(head, lowerHead);

  const iconRank = (rel: string, sizes: string | null) => {
    const r = rel.toLowerCase();
    const size = Number(/(\d+)x\d+/.exec(sizes ?? "")?.[1] ?? 0);
    if (r.includes("apple-touch-icon")) return 3000 + size;
    if (r.split(/\s+/).includes("icon")) return 1000 + size;
    return -1;
  };
  const icon = links
    .map((t) => ({ href: attr(t, "href"), rank: iconRank(attr(t, "rel") ?? "", attr(t, "sizes")) }))
    .filter((l) => l.href && l.rank >= 0)
    .sort((a, b) => b.rank - a.rank)[0];

  const ogTitle = meta("og:title", "twitter:title");
  const desc = meta("og:description", "description", "twitter:description");
  const bodyStart = html.toLowerCase().indexOf("<body");
  const bodyGt = bodyStart < 0 ? -1 : html.indexOf(">", bodyStart);
  const body = bodyGt < 0 ? "" : html.slice(bodyGt + 1, bodyGt + 1 + MAX_BODY);
  const textSample = cleanText(stripBlocks(body), 2000) ?? "";

  return {
    title: cleanText(ogTitle ?? titleTag, MAX_TITLE) ?? fallbackTitle,
    tagline: cleanText(desc, MAX_TAGLINE),
    description: cleanText(desc, MAX_DESC),
    logoUrl: absolute(icon?.href ?? null, pageUrl) ?? absolute("/favicon.ico", pageUrl),
    ogImageUrl: absolute(meta("og:image", "og:image:url", "twitter:image"), pageUrl),
    textSample,
  };
}

export function avatarFor(identity: ListingIdentity): string | null {
  const handle = identity.key.split(":")[1];
  switch (identity.kind) {
    case "x":
      return `https://unavatar.io/x/${handle}`;
    case "instagram":
      return `https://unavatar.io/instagram/${handle}`;
    case "youtube":
      return `https://unavatar.io/youtube/${handle}`;
    case "github":
      return `https://github.com/${handle.split("/")[0]}.png?size=128`;
    default:
      return null;
  }
}

export type MetadataFetcher = (identity: ListingIdentity) => Promise<ListingMetadata>;

export function makeMetadataFetcher(fetchOpts: Omit<SafeFetchOptions, "method"> = {}): MetadataFetcher {
  return async (identity) => {
    const fallback: ListingMetadata = {
      title: identity.display,
      tagline: null,
      description: null,
      logoUrl: avatarFor(identity),
      ogImageUrl: null,
      textSample: "",
    };
    // Social profiles block bots; the handle + avatar is enough.
    if (identity.kind === "x" || identity.kind === "instagram" || identity.kind === "linkedin") return fallback;
    try {
      const res = await safeFetch(identity.url, { ...fetchOpts, method: "GET" });
      if (res.status >= 400 || !/html/i.test(res.contentType)) return fallback;
      const parsed = parseHtmlMetadata(res.body, res.finalUrl, identity.display);
      return { ...parsed, logoUrl: avatarFor(identity) ?? parsed.logoUrl };
    } catch {
      return fallback;
    }
  };
}

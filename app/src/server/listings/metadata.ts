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

export function cleanText(s: string | null | undefined, max: number): string | null {
  if (!s) return null;
  const out = s
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 31 ? String.fromCodePoint(code) : " ";
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/<[^>]*>/g, " ")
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

/** Pure HTML → metadata parser (unit-tested). */
export function parseHtmlMetadata(html: string, pageUrl: string, fallbackTitle: string): ListingMetadata {
  const head = html.slice(0, 300_000);
  const metas = head.match(/<meta\b[^>]*>/gi) ?? [];
  const links = head.match(/<link\b[^>]*>/gi) ?? [];
  const meta = (...keys: string[]) => {
    for (const k of keys) {
      const tag = metas.find((t) => (attr(t, "property") ?? attr(t, "name") ?? "").toLowerCase() === k);
      const v = tag && attr(tag, "content");
      if (v) return v;
    }
    return null;
  };
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? null;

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
  const body = /<body[^>]*>([\s\S]*)/i.exec(html)?.[1] ?? "";
  const textSample = cleanText(body.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " "), 2000) ?? "";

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

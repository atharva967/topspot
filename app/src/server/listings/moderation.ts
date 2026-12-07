/**
 * Listing moderation. Source: techspec.md §6.3.
 *   reject → no checkout is created
 *   review → payment accepted, listing goes live, appears in the admin queue (step 7)
 *   ok     → live
 * The AI classifier (Claude Haiku) plugs in as `classify` in step 7; without it we use rules only.
 */
import { inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { bannedHosts } from "@/db/schema";
import type { ListingIdentity } from "./identity";
import type { ListingMetadata } from "./metadata";

export type Verdict = "ok" | "review" | "reject";

export interface ModerationResult {
  verdict: Verdict;
  reasons: string[];
  checks: Record<string, unknown>;
}

const ADULT = /\b(porn|xxx|nsfw|onlyfans|escort|camgirl|hentai|nude|sex ?chat|adult (?:content|site)|18\+ ?only)\b/i;
const GAMBLING = /\b(casino|betting|sportsbook|satta|matka|slot machine|online slots|poker room|bet ?\d+x)\b/i;
const SCAM = /\b(guaranteed (?:returns|profit)|double your (?:money|crypto)|investment plan .{0,20}daily|airdrop claim|wallet ?connect.{0,20}claim|giveaway.{0,20}(?:btc|eth|usdt))\b/i;
const ADULT_TLDS = /\.(xxx|porn|sex|adult)$/i;

/**
 * Hosts to check against banned_hosts: the host and every parent domain.
 * Trailing dots are removed ("evil.com." is the same site as "evil.com"), so they can't dodge a ban.
 */
export function hostChain(url: string): string[] {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
    const parts = host.split(".");
    if (parts.some((p) => p === "")) return [host];
    return parts.slice(0, -1).map((_, i) => parts.slice(i).join("."));
  } catch {
    return [];
  }
}

/** The banned_hosts entry that covers this URL (the host or a parent domain), or null. */
export async function bannedHostFor(db: Db, url: string): Promise<string | null> {
  const chain = hostChain(url);
  if (!chain.length) return null;
  const [hit] = await db.select({ host: bannedHosts.host }).from(bannedHosts).where(inArray(bannedHosts.host, chain));
  return hit?.host ?? null;
}

export type SafeBrowsingCheck = (url: string) => Promise<boolean>; // true = threat

/** Threat lists checked for every new website listing. */
export const WEB_RISK_THREAT_TYPES = ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"] as const;

/** Lookup URL for Google Web Risk `uris:search` (one URL per call). */
export function webRiskUrl(apiKey: string, url: string): string {
  const q = new URLSearchParams();
  for (const t of WEB_RISK_THREAT_TYPES) q.append("threatTypes", t);
  q.set("uri", url);
  q.set("key", apiKey);
  return `https://webrisk.googleapis.com/v1/uris:search?${q}`;
}

/**
 * Google Web Risk Lookup API — the commercial version of Safe Browsing (the free Safe Browsing
 * API is for non-commercial use only). `{}` = not on any list; `{ threat: { threatTypes } }` = flagged.
 */
export function makeWebRiskCheck(apiKey: string | undefined, fetchImpl: typeof fetch = fetch): SafeBrowsingCheck | null {
  if (!apiKey) return null;
  return async (url) => {
    const res = await fetchImpl(webRiskUrl(apiKey, url), { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`web risk ${res.status}`);
    const json = (await res.json()) as { threat?: { threatTypes?: unknown[] } };
    return Array.isArray(json.threat?.threatTypes) && json.threat.threatTypes.length > 0;
  };
}

export async function moderateListing(
  db: Db,
  identity: ListingIdentity,
  meta: ListingMetadata,
  deps: { safeBrowsing?: SafeBrowsingCheck | null } = {},
): Promise<ModerationResult> {
  const reasons: string[] = [];
  const checks: Record<string, unknown> = {};
  let verdict: Verdict = "ok";
  const bump = (v: Verdict, reason: string) => {
    reasons.push(reason);
    if (v === "reject" || (v === "review" && verdict === "ok")) verdict = v;
  };

  const chain = hostChain(identity.url);
  const banned = await bannedHostFor(db, identity.url);
  if (banned) bump("reject", `banned host: ${banned}`);
  if (ADULT_TLDS.test(chain[0] ?? "")) bump("reject", "adult domain");

  const text = [meta.title, meta.tagline, meta.description, identity.url].filter(Boolean).join(" ");
  if (ADULT.test(text)) bump("reject", "adult content");
  if (GAMBLING.test(text)) bump("review", "possible gambling");
  if (SCAM.test(text)) bump("review", "possible scam wording");
  if (ADULT.test(meta.textSample)) bump("review", "adult words on page");

  if (deps.safeBrowsing && identity.kind === "web") {
    try {
      const threat = await deps.safeBrowsing(identity.url);
      checks.safeBrowsing = threat ? "threat" : "clean";
      if (threat) bump("reject", "flagged by Google Web Risk (malware / phishing)");
    } catch (err) {
      checks.safeBrowsing = "error";
      bump("review", `link safety check unavailable: ${(err as Error).message}`);
    }
  } else {
    checks.safeBrowsing = "skipped";
  }

  return { verdict, reasons, checks };
}

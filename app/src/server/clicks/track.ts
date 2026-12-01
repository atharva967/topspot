/**
 * Outbound click tracking (techspec §9). Called by /go/[slug].
 *  - bots/crawlers/link previewers are recorded with is_bot = true (excluded from stats)
 *  - the same visitor (ip+ua hash) is counted at most once per listing per 30 minutes
 * Step 6 adds daily rollups and public click/CPC numbers; the raw data is collected from now.
 */
import { and, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { clicks } from "@/db/schema";

export const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

const BOT_UA =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegrambot|discordbot|linkedinbot|embedly|quora link|pinterest|vkshare|w3c_validator|curl|wget|python-requests|httpclient|headless|lighthouse|pagespeed|monitor|uptime/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua || ua.length < 10 || BOT_UA.test(ua);
}

export function referrerHost(ref: string | null | undefined): string | null {
  if (!ref) return null;
  try {
    return new URL(ref).hostname.replace(/^www\./, "").slice(0, 120);
  } catch {
    return null;
  }
}

export async function recordClick(
  db: Db,
  args: {
    listingId: string;
    boardKey: string | null;
    region: string | null;
    visitorHash: string | null;
    userAgent: string | null;
    referrer: string | null;
    country: string | null;
    now?: Date;
  },
): Promise<"counted" | "duplicate" | "bot"> {
  const now = args.now ?? new Date();
  const bot = isBotUserAgent(args.userAgent);
  if (!bot && args.visitorHash) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(clicks)
      .where(
        and(
          eq(clicks.listingId, args.listingId),
          eq(clicks.uaHash, args.visitorHash),
          eq(clicks.isBot, false),
          gte(clicks.ts, new Date(now.getTime() - DEDUPE_WINDOW_MS)),
        ),
      );
    if (n > 0) return "duplicate";
  }
  await db.insert(clicks).values({
    listingId: args.listingId,
    boardKey: args.boardKey,
    region: args.region,
    ts: now,
    referrerHost: referrerHost(args.referrer),
    country: args.country?.slice(0, 2).toUpperCase() ?? null,
    uaHash: args.visitorHash,
    isBot: bot,
  });
  return bot ? "bot" : "counted";
}

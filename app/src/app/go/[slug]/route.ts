import { NextResponse, after } from "next/server";
import { and, desc, eq, gt } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listingRegionTotals, listings } from "@/db/schema";
import { hashForAbuse } from "@/server/claims/start-claim";
import { clientKey } from "@/server/security/client-ip";
import { recordClick } from "@/server/clicks/track";
import { env } from "@/server/env";
import { parseBoardKey } from "@/server/ranking/windows";

/**
 * GET /go/:slug?b=<boardKey> — outbound redirect to a listing (techspec §9).
 * The click is recorded after the redirect is sent, so visitors never wait for it.
 */
export async function GET(req: Request, ctx: RouteContext<"/go/[slug]">) {
  const { slug } = await ctx.params;
  const db = getDb();
  const [l] = await db
    .select({ id: listings.id, url: listings.url })
    .from(listings)
    .where(and(eq(listings.slug, slug), eq(listings.status, "live")));
  // Unknown or hidden listing: back to our own home page (APP_URL, not the request host), never cached.
  if (!l) return NextResponse.redirect(new URL("/", env().APP_URL), { status: 307, headers: { "cache-control": "no-store" } });

  const target = new URL(l.url);
  const board = new URL(req.url).searchParams.get("b") ?? "";
  const ref = parseBoardKey(board);
  if (target.hostname !== "x.com" && target.hostname !== "www.instagram.com" && target.hostname !== "www.linkedin.com") {
    target.searchParams.set("utm_source", "topspot");
    target.searchParams.set("utm_medium", "leaderboard");
    if (ref) target.searchParams.set("utm_campaign", ref.region);
  }

  // Clicks from outside a board (listing page, badge…) count for the listing's main region (most money paid).
  let region: string | null = ref?.region ?? null;
  if (!region) {
    const [main] = await db
      .select({ region: listingRegionTotals.region })
      .from(listingRegionTotals)
      .where(and(eq(listingRegionTotals.listingId, l.id), gt(listingRegionTotals.totalMinor, 0)))
      .orderBy(desc(listingRegionTotals.totalMinor))
      .limit(1);
    region = main?.region ?? null;
  }

  const h = req.headers;
  const ip = clientKey(h);
  const ua = h.get("user-agent");
  const visitorHash = hashForAbuse(`${ip}|${ua ?? ""}`, env().IP_HASH_SALT);
  after(() =>
    recordClick(db, {
      listingId: l.id,
      boardKey: ref ? board : null,
      region,
      visitorHash,
      userAgent: ua,
      referrer: h.get("referer"),
      country: h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry"),
    }).catch((err) => console.error("[click] failed", err)),
  );

  return NextResponse.redirect(target, { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "strict-origin-when-cross-origin" } });
}

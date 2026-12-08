import { NextResponse, type NextRequest } from "next/server";
import { CONSENT_COOKIE, mayRememberRegion } from "@/lib/consent";
import { isLocalPreview } from "@/server/local-preview";
import { isStaging } from "@/server/staging";
import { getDb } from "@/db/client";
import { isLiveListingSlug, listingSlugFromPath } from "@/server/listings/exists";

/**
 * Region routing (techspec §3):
 *  - "/" → "/in" or "/global" using, in order: saved choice (cookie), edge country header, Accept-Language.
 *  - Visiting /in… or /global… remembers the choice for next time — only after cookie consent ("Accept all").
 */
const COOKIE = "ts_region";
const SESSION_COOKIE = "ts_session"; // same name as server/auth/session.ts (kept separate: that module is server-only)

function guessRegion(req: NextRequest): "in" | "global" {
  const saved = req.cookies.get(COOKIE)?.value;
  if (saved === "in" || saved === "global") return saved;
  const country = req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry");
  if (country) return country.toUpperCase() === "IN" ? "in" : "global";
  const lang = req.headers.get("accept-language") ?? "";
  return /\b(en-IN|hi|bn|ta|te|mr|gu|kn|ml|pa)\b/i.test(lang) ? "in" : "global";
}

/** Same rule as env().devTools: simulator, dev mailbox and "simulate a bid" exist only locally and on staging. */
const devToolsEnabled = () =>
  process.env.NODE_ENV !== "production" ||
  isLocalPreview(process.env.TOPSPOT_LOCAL_PREVIEW, process.env.APP_URL ?? "", process.env.DATABASE_URL) ||
  isStaging();

/**
 * Listing pages stream (their shell goes out with a 200 before the listing is looked up), so a missing
 * listing is answered here with a real 404. Rewrites to a path no route matches, which renders the
 * site's normal "not found" page. If the database can't be reached, the page decides as before.
 */
const NO_ROUTE = "/p/_/_missing";

async function missingListing(req: NextRequest, slug: string): Promise<NextResponse | null> {
  try {
    if (await isLiveListingSlug(getDb(), slug)) return null;
  } catch {
    return null;
  }
  const url = req.nextUrl.clone();
  url.pathname = NO_ROUTE;
  url.search = "";
  return NextResponse.rewrite(url, { status: 404, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const listingSlug = listingSlugFromPath(pathname);
  if (listingSlug !== null) return (await missingListing(req, listingSlug)) ?? NextResponse.next();
  // On the real site the dev pages answer a plain 404 (the pages also refuse on their own, but with a 200 shell).
  if ((pathname.startsWith("/dev/") || pathname === "/dev" || pathname.startsWith("/api/dev/")) && !devToolsEnabled()) {
    return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
  }
  // Quick pre-check only: the dashboard pages still verify the session themselves.
  if ((pathname.startsWith("/dashboard") || pathname === "/admin" || pathname.startsWith("/admin/")) && !req.cookies.get(SESSION_COOKIE)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url, 307);
  }
  if (pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = `/${guessRegion(req)}`;
    return NextResponse.redirect(url, 307);
  }
  const m = /^\/(in|global)(\/|$)/.exec(pathname);
  if (m && req.cookies.get(COOKIE)?.value !== m[1] && mayRememberRegion(req.cookies.get(CONSENT_COOKIE)?.value)) {
    const res = NextResponse.next();
    res.cookies.set(COOKIE, m[1], { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return res;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/p/:slug", "/dev", "/dev/:path*", "/api/dev/:path*", "/", "/in/:path*", "/global/:path*", "/in", "/global", "/dashboard", "/dashboard/:path*", "/admin", "/admin/:path*"],
};

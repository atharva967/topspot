import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CITY_NAMES, INDIA_CITIES, isRegionCode, REGIONS, type CitySlug, type RegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { getActivity, getBoardView, getCategories, type BoardRow } from "@/server/boards/view";
import { siteUrl } from "@/server/seo/seo";
import { clientRules, getRegionRules } from "@/server/config/region-rules";
import { JsonLd } from "@/components/seo/json-ld";
import { localDate, type BoardRef } from "@/server/ranking/windows";
import { getDefaultTenantId } from "@/server/tenant";
import type { ScopeLink } from "@/lib/paths";
import { ClaimBox } from "@/components/claim/claim-box";
import { RegionFlag } from "@/components/ui/region-flag";
import { ActivityFeed } from "./activity-feed";
import { BoardTabs } from "./board-tabs";
import { DevBidButton } from "./dev-bid-button";
import { HowItWorks } from "./how-it-works";
import { Leaderboard } from "./leaderboard";
import { LiveBoardProvider } from "./live-board-context";
import { StatTiles } from "./stat-tiles";

export interface BoardScreenProps {
  region: RegionCode;
  scope: ScopeLink;
  window: "all" | "today";
  /** Archive day (YYYY-MM-DD) — frozen board, no claim box. */
  archiveDate?: string;
}

type RouteParams = Promise<{ region: string; category?: string; city?: string; date?: string }>;

/**
 * A complete board page: claim hero, stats, tabs, podium + rows, live activity.
 * Route params are resolved INSIDE the Suspense boundary so navigation stays instant.
 */
export function BoardScreen({ params, kind, window }: { params: RouteParams; kind: "region" | "category" | "city" | "day"; window: "all" | "today" }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl px-4 pt-10 sm:pt-14">
          <BoardSkeleton />
        </div>
      }
    >
      <ResolvedBoard params={params} kind={kind} window={window} />
    </Suspense>
  );
}

async function ResolvedBoard({ params, kind, window }: { params: RouteParams; kind: "region" | "category" | "city" | "day"; window: "all" | "today" }) {
  const p = await params;
  await connection();
  if (!isRegionCode(p.region)) notFound();
  const region = p.region;
  let scope: ScopeLink = { type: "region" };
  let archiveDate: string | undefined;
  if (kind === "category") {
    if (!p.category || !/^[a-z0-9-]+$/.test(p.category)) notFound();
    scope = { type: "category", slug: p.category };
  } else if (kind === "city") {
    if (region !== "in" || !p.city || !(INDIA_CITIES as readonly string[]).includes(p.city)) notFound();
    scope = { type: "city", slug: p.city };
  } else if (kind === "day") {
    const d = p.date ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d > localDate(new Date(), REGIONS[region].timezone)) notFound();
    archiveDate = d;
  }
  return (
    <div data-region={region} className="relative">
      <div className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px]" aria-hidden />
      <div className="mx-auto w-full max-w-6xl px-4 pt-10 sm:pt-14">
        <BoardData region={region} scope={scope} window={window} archiveDate={archiveDate} />
        <HowItWorks region={region} />
      </div>
    </div>
  );
}

/** schema.org ItemList of the top 10 (+ WebSite on the main region boards). */
function boardJsonLd(region: RegionCode, rows: BoardRow[], scopeName: string | null, isHome: boolean) {
  const base = siteUrl();
  const name = `TopSpot ${REGIONS[region].name}${scopeName ? ` · ${scopeName}` : ""} leaderboard`;
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    numberOfItems: rows.length,
    itemListElement: rows.slice(0, 10).map((r) => ({ "@type": "ListItem", position: r.rank, name: r.title, url: `${base}/p/${r.slug}` })),
  };
  return isHome ? [{ "@context": "https://schema.org", "@type": "WebSite", name: "TopSpot", url: `${base}/${region}` }, list] : [list];
}

async function BoardData({ region, scope, window, archiveDate }: BoardScreenProps) {
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const rules = REGIONS[region];
  const date = archiveDate ?? localDate(new Date(), rules.timezone);
  const ref: BoardRef = {
    region,
    scope: scope.type === "city" ? { type: "city", slug: scope.slug as CitySlug } : scope,
    window: window === "today" || archiveDate ? { type: "day", date: date as `${number}-${number}-${number}` } : { type: "all" },
  };
  const [view, feed, categories, liveRules] = await Promise.all([
    getBoardView(db, tenantId, ref),
    getActivity(db, tenantId, region),
    getCategories(db, tenantId),
    getRegionRules(db, region),
  ]);
  const scopeName =
    scope.type === "category" ? categories.find((c) => c.slug === scope.slug)?.name : scope.type === "city" ? CITY_NAMES[scope.slug as CitySlug] : null;
  const showDevTools = env().devTools && env().paymentsProvider === "fake";

  return (
    <LiveBoardProvider initial={view} initialFeed={feed} pollMs={archiveDate ? 3_600_000 : 8000}>
      <JsonLd data={boardJsonLd(region, view.rows, scopeName ?? null, scope.type === "region" && window === "all" && !archiveDate)} />
      {archiveDate ? (
        <header className="text-center">
          <p className="text-sm font-semibold tracking-widest text-accent uppercase">Daily archive · {rules.name}</p>
          <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            {new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </h1>
          <p className="mt-2 text-muted">Frozen at midnight {region === "in" ? "IST" : "UTC"}. Rank is what each listing spent that day.</p>
        </header>
      ) : (
        <>
          <p className="mb-4 text-center text-sm font-medium text-muted">
            <span className="rounded-full border border-line bg-elev px-3 py-1">
              <RegionFlag region={region} /> {region === "in" ? "India board · pay in ₹ with UPI" : "Global board · pay in $"}
              {scopeName && <> · {scopeName}</>}
            </span>
          </p>
          <ClaimBox
            region={region}
            categories={categories}
            defaultCategory={scope.type === "category" ? scope.slug : undefined}
            defaultCity={scope.type === "city" ? scope.slug : undefined}
            fallbackTakeFirst={view.stats.takeFirstUnits}
            rules={clientRules(liveRules)}
          />
        </>
      )}

      <div className="mt-12">
        <StatTiles />
      </div>

      {!archiveDate && (
        <div className="mt-10">
          <BoardTabs region={region} scope={scope} window={window} categories={categories} />
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 pt-6">
          <Leaderboard />
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ActivityFeed />
        </aside>
      </div>
      {showDevTools && <DevBidButton region={region} />}
    </LiveBoardProvider>
  );
}

function BoardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-label="Loading board">
      <div className="mx-auto h-16 max-w-xl rounded-2xl bg-sunken" />
      <div className="mx-auto h-12 max-w-3xl rounded-xl bg-sunken" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 rounded-2xl bg-sunken" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-64 rounded-3xl bg-sunken" />
        ))}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BellRing, Crown, TimerOff } from "lucide-react";
import { getDb } from "@/db/client";
import { getRetakeView } from "@/server/alerts/retake-view";
import { getCategories } from "@/server/boards/view";
import { clientRules, getRegionRules } from "@/server/config/region-rules";
import { CITY_NAMES, REGIONS, type CitySlug } from "@/server/config/regions";
import { env } from "@/server/env";
import { formatUnits } from "@/server/money";
import { parseBoardKey } from "@/server/ranking/windows";
import { getDefaultTenantId } from "@/server/tenant";
import { ClaimBox } from "@/components/claim/claim-box";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ListingLogo } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Win your spot back", robots: { index: false } };

/** /claim?t=<signed retake link from an outbid alert> — prices are always recomputed live. */
export default function ClaimPage(props: PageProps<"/claim">) {
  return (
    <Suspense fallback={<p className="mx-auto mt-24 max-w-lg px-4">Checking the latest price…</p>}>
      <Retake searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Retake({ searchParams }: { searchParams: PageProps<"/claim">["searchParams"] }) {
  const t = String((await searchParams).t ?? "");
  await connection();
  const db = getDb();
  const view = await getRetakeView(db, t, env().RETAKE_LINK_SECRET);

  if (!view.ok) {
    return (
      <Shell region="global">
        <div className="mx-auto max-w-lg text-center">
          <TimerOff className="mx-auto size-10 text-muted" />
          <h1 className="mt-4 font-display text-3xl font-extrabold">
            {view.reason === "expired" ? "This link has expired" : view.reason === "gone" ? "This listing isn't available" : "This link isn't valid"}
          </h1>
          <p className="mt-2 text-muted">Retake links work for 72 hours. You can still raise your rank from the board.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/in" className="rounded-xl border border-line px-5 py-2.5 font-semibold">
              India board
            </Link>
            <Link href="/global" className="rounded-xl border border-line px-5 py-2.5 font-semibold">
              Global board
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  const rules = REGIONS[view.region];
  const fmt = (n: number) => formatUnits(n, rules);
  const ref = parseBoardKey(view.boardKey)!;
  const categories = await getCategories(db, await getDefaultTenantId(db));
  const scopeName =
    ref.scope.type === "category"
      ? (categories.find((c) => c.slug === (ref.scope as { slug: string }).slug)?.name ?? ref.scope.slug)
      : ref.scope.type === "city"
        ? CITY_NAMES[ref.scope.slug as CitySlug]
        : null;
  const boardLabel = `${scopeName ? `${scopeName} board · ${rules.name}` : `${rules.name} board`}${ref.window.type === "day" ? " · today" : ""}`;
  const charge = view.neededTotalUnits - view.currentTotalUnits;

  return (
    <Shell region={view.region}>
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-4 rounded-3xl border border-line bg-elev p-5">
          <ListingLogo src={view.listing.logoUrl} name={view.listing.title} size={56} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold tracking-widest text-accent uppercase">
              <BellRing className="size-3.5" /> Outbid alert
            </p>
            <h1 className="truncate font-display text-2xl font-extrabold">
              {view.alreadyThere ? `${view.listing.title} is back at #${view.currentRank}` : `Win back #${view.targetRank} for ${view.listing.title}`}
            </h1>
            <p className="text-sm text-muted">
              {boardLabel} · now #{view.currentRank ?? "–"}
              {view.rival && !view.alreadyThere && (
                <>
                  {" "}
                  · <Crown className="inline size-3.5 text-[var(--gold-2)]" /> held by{" "}
                  <Link href={`/p/${view.rival.slug}`} className="underline">
                    {view.rival.title}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="text-right">
            <p className="tabular font-mono text-2xl font-bold">{fmt(charge)}</p>
            <p className="text-xs text-muted">to pay now (live price)</p>
          </div>
        </div>
      </div>
      <div className="mt-10">
        <ClaimBox
          region={view.region}
          categories={categories}
          fallbackTakeFirst={view.neededTotalUnits}
          rules={clientRules(await getRegionRules(db, view.region))}
          initial={{ input: view.listing.url, amountUnits: view.neededTotalUnits, lockInput: true, retakeToken: t, focusBoardKey: view.boardKey }}
        />
      </div>
    </Shell>
  );
}

function Shell({ region, children }: { region: "in" | "global"; children: React.ReactNode }) {
  return (
    <div data-region={region} className="flex min-h-full flex-1 flex-col">
      <SiteHeader region={region} />
      <main className="relative flex-1">
        <div className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" aria-hidden />
        <div className="mx-auto w-full max-w-6xl px-4 py-12">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

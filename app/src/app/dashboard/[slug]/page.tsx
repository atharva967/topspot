import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { getDb } from "@/db/client";
import { requireUser } from "@/server/auth/session";
import { REGIONS, type RegionCode } from "@/server/config/regions";
import { getListingDashboard } from "@/server/dashboard/view";
import { formatPrecise, formatUnits } from "@/server/money";
import { PageShell } from "@/components/site/page-shell";
import { ClicksChart } from "@/components/dashboard/clicks-chart";
import { AlertSettingsForm, EditListingForm } from "@/components/dashboard/forms";
import { RankSparkline } from "@/components/listing/rank-sparkline";
import { ListingLogo } from "@/components/ui/logo";
import { RegionFlag } from "@/components/ui/region-flag";
import { BadgeEmbed } from "@/components/badge/badge-embed";
import { badgeEmbed } from "@/server/badge/badge";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "Listing stats", robots: { index: false } };

export default function ListingDashboardPage({ params }: PageProps<"/dashboard/[slug]">) {
  return (
    <PageShell>
      <Suspense fallback={<div className="mt-8 h-96 animate-pulse rounded-3xl bg-sunken" />}>
        <Detail params={params} />
      </Suspense>
    </PageShell>
  );
}

const card = "rounded-3xl border border-line bg-elev p-5";

async function Detail({ params }: { params: PageProps<"/dashboard/[slug]">["params"] }) {
  const { slug } = await params;
  await connection();
  const user = await requireUser(`/dashboard/${slug}`);
  const d = await getListingDashboard(getDb(), user.email, slug);
  if (!d) notFound();
  const { listing, summary } = d;
  const isOwner = d.access === "owner";
  const totalClicks30 = d.clicksByDay.reduce((a, x) => a + x.clicks, 0);

  return (
    <div>
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> My listings
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <ListingLogo src={listing.logoUrl} name={listing.title} size={64} className="rounded-2xl" />
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="font-display text-2xl font-extrabold tracking-tight break-words sm:truncate sm:text-3xl">{listing.title}</h1>
          <p className="text-sm text-muted">
            {isOwner ? "You own this listing" : "You support this listing (only the owner can edit it)"} ·{" "}
            {listing.status === "live" ? "Live" : listing.status === "hidden" ? "Hidden while under review" : listing.status}
          </p>
        </div>
        <Link
          href={`/p/${listing.slug}`}
          className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold sm:w-auto sm:py-2"
        >
          Public page <ArrowUpRight className="size-4" />
        </Link>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {summary.regions.map((r) => {
          const rules = REGIONS[r.region];
          return (
            <section key={r.region} data-region={r.region} className={card}>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-muted">
                <RegionFlag region={r.region} /> {rules.name} board
              </h2>
              <p className="mt-2 font-display text-4xl font-extrabold">
                #{r.allTimeRank ?? "–"} <span className="text-base font-semibold text-faint">of {r.allTimeOf}</span>
              </p>
              <p className="text-sm text-muted">today #{r.todayRank ?? "–"} · total {formatUnits(r.totalUnits, rules)}</p>
              <p className="mt-2 text-sm">
                {r.cpcUnits !== null ? (
                  <>
                    Cost per click <b>{formatPrecise(r.cpcUnits, rules)}</b>
                  </>
                ) : (
                  <span className="text-muted">Cost per click appears after your first clicks</span>
                )}
              </p>
              <div className="mt-3">
                <p className="mb-1 text-xs text-muted">Rank history · all-time</p>
                <RankSparkline points={d.rankHistory[`${r.region}:all`] ?? []} />
              </div>
              <Link
                href={`/${r.region}?input=${encodeURIComponent(listing.url)}&amount=${r.totalUnits + rules.raiseStepUnits}#claim`}
                className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-accent to-accent-2 px-4 py-2.5 text-sm font-semibold text-accent-fg"
              >
                Raise on the {rules.name} board
              </Link>
            </section>
          );
        })}
        <section className={`${card} ${summary.regions.length === 0 ? "lg:col-span-3" : summary.regions.length === 1 ? "lg:col-span-2" : ""}`}>
          <h2 className="text-sm font-semibold text-muted">Clicks · last 30 days</h2>
          <p className="mt-1 font-display text-3xl font-extrabold">
            {totalClicks30} <span className="text-base font-semibold text-faint">· {summary.clicks.all} all-time</span>
          </p>
          <ClicksChart data={d.clicksByDay} />
          <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="mb-1 text-xs text-muted">Where visitors came from</p>
              {d.topReferrers.length ? (
                <ul className="space-y-0.5">
                  {d.topReferrers.map((r) => (
                    <li key={r.host} className="flex justify-between gap-2">
                      <span className="truncate">{r.host}</span>
                      <span className="tabular font-mono">{r.clicks}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-faint">No clicks yet</p>
              )}
            </div>
            <div>
              <p className="mb-1 text-xs text-muted">Countries</p>
              {d.topCountries.length ? (
                <ul className="space-y-0.5">
                  {d.topCountries.map((c) => (
                    <li key={c.country} className="flex justify-between gap-2">
                      <span>{c.country === "??" ? "Unknown" : c.country}</span>
                      <span className="tabular font-mono">{c.clicks}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-faint">No clicks yet</p>
              )}
            </div>
          </div>
        </section>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <section className={card}>
          <h2 className="font-display text-xl font-bold">Edit listing</h2>
          <div className="mt-4">
            {isOwner ? (
              <EditListingForm
                listing={{ ...listing }}
                categories={d.categories}
                showCity={summary.regions.some((r) => r.region === "in") || !!listing.city}
              />
            ) : (
              <p className="text-sm text-muted">Only the owner (the email that first listed it) can edit this listing.</p>
            )}
          </div>
        </section>
        <section className={card}>
          <h2 className="font-display text-xl font-bold">Outbid alerts</h2>
          <p className="mt-1 text-sm text-muted">Emails go to {user.email}. Max one per board every 10 minutes.</p>
          <div className="mt-4">
            <AlertSettingsForm
              listingId={listing.id}
              rules={d.alerts.rules}
              muted={!d.alerts.mutedUntil ? "none" : new Date(d.alerts.mutedUntil).getFullYear() > 2090 ? "off" : "paused"}
            />
          </div>
        </section>
      </div>

      {listing.status === "live" && summary.regions.length > 0 && (
        <section className={`${card} mt-6`}>
          <h2 className="font-display text-xl font-bold">Rank badge for your site</h2>
          <p className="mt-1 text-sm text-muted">Put your live rank on your website or GitHub README. Visitors who click it land on your TopSpot page.</p>
          <BadgeEmbed className="mt-4" {...badgeEmbed(env().APP_URL, listing.slug, listing.title)} />
        </section>
      )}

      <section className={`${card} mt-6`}>
        <h2 className="font-display text-xl font-bold">Payments</h2>
        {/* Phones: a compact list. Wider screens: the table. */}
        <ul className="mt-3 divide-y divide-line text-sm sm:hidden">
          {d.payments.map((p, i) => (
            <li key={`m-${i}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="capitalize">
                  <RegionFlag region={p.region as RegionCode} /> {p.kind}
                  {p.yours ? " · you" : ""}
                </p>
                <p className="text-xs text-muted">
                  {new Date(p.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} ·{" "}
                  <span className={p.status === "succeeded" ? "text-up" : p.status === "failed" ? "text-down" : undefined}>{p.status}</span>
                  {p.ledgerRef && <span className="font-mono"> · {p.ledgerRef}</span>}
                </p>
              </div>
              <span className="tabular shrink-0 font-mono font-semibold">{formatUnits(p.amountUnits, REGIONS[p.region])}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs text-muted uppercase">
              <tr>
                <th className="py-2">Date</th>
                <th>Board</th>
                <th>Type</th>
                <th>Status</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Ledger ref</th>
              </tr>
            </thead>
            <tbody>
              {d.payments.map((p, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-2">{new Date(p.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td>
                    <RegionFlag region={p.region as RegionCode} /> {REGIONS[p.region].name}
                  </td>
                  <td className="capitalize">
                    {p.kind}
                    {p.yours ? " · you" : ""}
                  </td>
                  <td className={p.status === "succeeded" ? "text-up" : p.status === "failed" ? "text-down" : "text-muted"}>{p.status}</td>
                  <td className="tabular text-right font-mono">{formatUnits(p.amountUnits, REGIONS[p.region])}</td>
                  <td className="text-right font-mono text-xs text-muted">{p.ledgerRef ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

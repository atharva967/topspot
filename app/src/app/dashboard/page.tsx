import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, BarChart3, LogOut, MousePointerClick, Plus } from "lucide-react";
import { getDb } from "@/db/client";
import { requireUser } from "@/server/auth/session";
import { REGIONS } from "@/server/config/regions";
import { getDashboard } from "@/server/dashboard/view";
import { formatPrecise, formatUnits } from "@/server/money";
import { logoutAction } from "@/app/actions/auth";
import { PageShell } from "@/components/site/page-shell";
import { ListingLogo } from "@/components/ui/logo";
import { RegionFlag } from "@/components/ui/region-flag";
import { DataRights } from "@/components/dashboard/forms";

export const metadata: Metadata = { title: "My listings", robots: { index: false } };

export default function DashboardPage() {
  return (
    <PageShell>
      <Suspense fallback={<div className="mt-8 h-64 animate-pulse rounded-3xl bg-sunken" />}>
        <Dashboard />
      </Suspense>
    </PageShell>
  );
}

async function Dashboard() {
  await connection();
  const user = await requireUser("/dashboard");
  const items = await getDashboard(getDb(), user.email);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">My listings</h1>
          <p className="mt-1 text-sm text-muted">Signed in as {user.email}</p>
        </div>
        <form action={logoutAction}>
          <button className="inline-flex items-center gap-1.5 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-muted hover:text-fg">
            <LogOut className="size-4" /> Log out
          </button>
        </form>
      </div>

      {items.length === 0 ? (
        <div className="mt-10 rounded-3xl border-2 border-dashed border-line p-10 text-center">
          <h2 className="font-display text-xl font-bold">No listings for this email yet</h2>
          <p className="mt-1 text-muted">Listings show up here when you pay for one with {user.email}.</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/in#claim" className="rounded-xl bg-fg px-5 py-2.5 font-semibold text-bg">
              List on the India board
            </Link>
            <Link href="/global#claim" className="rounded-xl border border-line px-5 py-2.5 font-semibold">
              Global board
            </Link>
          </div>
        </div>
      ) : (
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {items.map((l) => (
            <li key={l.id} className="flex flex-col rounded-3xl border border-line bg-elev p-5">
              <div className="flex items-start gap-3">
                <ListingLogo src={l.logoUrl} name={l.title} size={48} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-lg font-bold">{l.title}</h2>
                  <p className="text-xs text-muted">
                    {l.access === "owner" ? "Owner" : "Supporter"} · {l.status === "live" ? "Live" : l.status === "hidden" ? "Hidden (under review)" : l.status}
                  </p>
                </div>
                <Link href={`/p/${l.slug}`} className="inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
                  Public page <ArrowUpRight className="size-3" />
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Stat icon={<MousePointerClick className="size-3.5" />} label="clicks · 7d" value={String(l.clicks.d7)} />
                <Stat icon={<MousePointerClick className="size-3.5" />} label="clicks · 30d" value={String(l.clicks.d30)} />
                <Stat icon={<BarChart3 className="size-3.5" />} label="all-time clicks" value={String(l.clicks.all)} />
              </div>

              <ul className="mt-3 space-y-2">
                {l.regions.map((r) => {
                  const rules = REGIONS[r.region];
                  const fmt = (n: number) => formatUnits(n, rules);
                  return (
                    <li key={r.region} data-region={r.region} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-sunken px-3 py-2 text-sm">
                      <RegionFlag region={r.region} />
                      <b>#{r.allTimeRank ?? "–"}</b>
                      <span className="text-muted">of {r.allTimeOf}</span>
                      <span className="text-muted">· today #{r.todayRank ?? "–"}</span>
                      <span className="tabular ml-auto font-mono">{fmt(r.totalUnits)}</span>
                      <span className="w-full text-xs text-muted">{r.cpcUnits !== null ? `Cost per click: ${formatPrecise(r.cpcUnits, rules)}` : "Cost per click appears after your first clicks"}</span>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 flex gap-2">
                <Link href={`/dashboard/${l.slug}`} className="flex-1 rounded-xl bg-fg px-4 py-2.5 text-center text-sm font-semibold text-bg">
                  Stats &amp; settings
                </Link>
                {l.regions[0] && (
                  <Link
                    href={`/${l.regions[0].region}?input=${encodeURIComponent(l.url)}&amount=${l.regions[0].totalUnits + REGIONS[l.regions[0].region].raiseStepUnits}#claim`}
                    className="inline-flex items-center gap-1 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-accent hover:text-accent"
                  >
                    <Plus className="size-4" /> Raise
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="mt-10 rounded-3xl border border-line bg-elev p-5">
        <h2 className="font-display text-xl font-bold">Your data</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Your rights under India&apos;s DPDP Act and the GDPR. More in the{" "}
          <Link href="/privacy#rights" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
        <DataRights />
      </section>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line px-2 py-2">
      <p className="tabular font-mono text-xl font-bold">{value}</p>
      <p className="flex items-center justify-center gap-1 text-[11px] text-muted">
        {icon}
        {label}
      </p>
    </div>
  );
}

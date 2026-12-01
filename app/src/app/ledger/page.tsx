import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Download, ShieldCheck } from "lucide-react";
import { getDb } from "@/db/client";
import { isRegionCode, REGIONS, type RegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { countLedgerRows, getLedgerRows, getLedgerTotals, LEDGER_PAGE_SIZE } from "@/server/ledger/ledger";
import { formatMinor, formatUnits } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { pageMeta } from "@/server/seo/seo";
import { PageShell } from "@/components/site/page-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { RegionFlag } from "@/components/ui/region-flag";
import { cn } from "@/lib/cn";

export const metadata: Metadata = pageMeta({
  title: "Public payment ledger",
  description: "Every payment on TopSpot, with a public reference for each. The money raised on the boards adds up from this list. Download it as CSV.",
  path: "/ledger",
});

export default function LedgerPage(props: PageProps<"/ledger">) {
  return (
    <PageShell width="max-w-5xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
        <Ledger searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

const KIND: Record<string, string> = { new: "New", raise: "Raise", retake: "Retake", free_post: "Free post" };

async function Ledger({ searchParams }: { searchParams: PageProps<"/ledger">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const region: RegionCode | null = isRegionCode(sp.region) ? sp.region : null;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(sp.page ?? "1"), 10) || 1));
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const [totals, rows, total] = await Promise.all([
    getLedgerTotals(db, tenantId),
    getLedgerRows(db, tenantId, { region, offset: (page - 1) * LEDGER_PAGE_SIZE }),
    countLedgerRows(db, tenantId, region),
  ]);
  const pages = Math.max(1, Math.ceil(total / LEDGER_PAGE_SIZE));
  const qs = (p: { region?: RegionCode | null; page?: number }) => {
    const q = new URLSearchParams();
    const r = p.region === undefined ? region : p.region;
    if (r) q.set("region", r);
    if (p.page && p.page > 1) q.set("page", String(p.page));
    const s = q.toString();
    return s ? `?${s}` : "";
  };
  const app = env().APP_URL.replace(/\/$/, "");

  return (
    <div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Dataset",
          name: "TopSpot public payment ledger",
          description: "Every payment made to rank on the TopSpot leaderboards (India in INR, Global in USD), with a public reference hash per payment.",
          url: `${app}/ledger`,
          isAccessibleForFree: true,
          creator: { "@type": "Organization", name: "TopSpot", url: app },
          distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${app}/ledger.csv` }],
        }}
      />
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Public ledger</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Every payment on TopSpot, newest first. The &ldquo;raised&rdquo; numbers on the boards are added up from this list. Each payment has a public reference; payer
        emails are never shown.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {totals.map((t) => (
          <div key={t.region} data-region={t.region} className="rounded-3xl border border-line bg-elev p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-muted">
              <RegionFlag region={t.region} /> {REGIONS[t.region].name} board
            </p>
            <p className="tabular mt-1 font-mono text-3xl font-bold text-gradient">{formatUnits(t.raisedUnits, REGIONS[t.region])}</p>
            <p className="text-sm text-muted">
              raised from {t.payments.toLocaleString("en-IN")} {t.payments === 1 ? "payment" : "payments"} · {formatUnits(t.raisedTodayUnits, REGIONS[t.region])} today
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        {([null, "in", "global"] as const).map((r) => (
          <Link
            key={r ?? "all"}
            href={`/ledger${qs({ region: r, page: 1 })}`}
            aria-current={region === r ? "page" : undefined}
            className={cn("rounded-full border px-3.5 py-1.5 text-sm font-semibold", region === r ? "border-fg bg-fg text-bg" : "border-line text-muted hover:text-fg")}
          >
            {r ? (
              <>
                <RegionFlag region={r} /> {REGIONS[r].name}
              </>
            ) : (
              "All boards"
            )}
          </Link>
        ))}
        <a href={`/ledger.csv${qs({ page: 1 })}`} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-1.5 text-sm font-semibold hover:border-accent hover:text-accent">
          <Download className="size-4" /> Download CSV
        </a>
      </div>

      {/* Phones: one card per payment. Tablets/desktop: the table below. */}
      <ul className="mt-4 divide-y divide-line rounded-3xl border border-line bg-elev sm:hidden">
        {rows.length === 0 && <li className="px-4 py-10 text-center text-muted">No payments yet.</li>}
        {rows.map((r, i) => {
          const rules = REGIONS[r.region];
          const counted = r.status === "succeeded";
          return (
            <li key={`m-${r.ref ?? i}-${r.at}`} className="px-4 py-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-semibold">
                  {r.listing ? (
                    <Link href={`/p/${r.listing.slug}`} className="hover:underline">
                      {r.listing.title}
                    </Link>
                  ) : (
                    <span className="text-faint">Hidden listing</span>
                  )}
                </span>
                <span className={cn("tabular shrink-0 font-mono font-semibold", !counted && "text-faint line-through")}>{formatMinor(r.amountMinor, rules)}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span>
                  <RegionFlag region={r.region} /> {rules.name}
                </span>
                <span>· {KIND[r.kind] ?? r.kind}</span>
                {!counted && <span className="rounded-full bg-down/10 px-1.5 font-semibold text-down">{r.status}</span>}
                <span>
                  · {new Date(r.at).toLocaleString("en-IN", { timeZone: rules.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
                {r.ref && <span className="ml-auto font-mono">{r.ref}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 hidden overflow-x-auto rounded-3xl border border-line bg-elev sm:block">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs text-muted uppercase">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th>Board</th>
              <th>Listing</th>
              <th>Type</th>
              <th className="text-right">Amount</th>
              <th className="px-4 text-right">Reference</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  No payments yet.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const rules = REGIONS[r.region];
              const counted = r.status === "succeeded";
              return (
                <tr key={`${r.ref ?? i}-${r.at}`} className="border-t border-line">
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">
                    {new Date(r.at).toLocaleString("en-IN", { timeZone: rules.timezone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}
                  </td>
                  <td className="whitespace-nowrap">
                    <RegionFlag region={r.region} /> {rules.name}
                  </td>
                  <td className="max-w-[220px] truncate">
                    {r.listing ? (
                      <Link href={`/p/${r.listing.slug}`} className="hover:underline">
                        {r.listing.title}
                      </Link>
                    ) : (
                      <span className="text-faint">Hidden listing</span>
                    )}
                  </td>
                  <td>
                    {KIND[r.kind] ?? r.kind}
                    {!counted && <span className="ml-1.5 rounded-full bg-down/10 px-1.5 py-0.5 text-[11px] font-semibold text-down">{r.status}</span>}
                  </td>
                  <td className={cn("tabular text-right font-mono whitespace-nowrap", !counted && "text-faint line-through")}>{formatMinor(r.amountMinor, rules)}</td>
                  <td className="px-4 text-right font-mono text-xs text-muted">{r.ref ?? "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Ledger pages">
          {page > 1 ? (
            <Link href={`/ledger${qs({ page: page - 1 })}`} className="rounded-xl border border-line px-3.5 py-1.5 font-semibold">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={`/ledger${qs({ page: page + 1 })}`} className="rounded-xl border border-line px-3.5 py-1.5 font-semibold">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      <p className="mt-6 flex items-start gap-2 text-xs text-faint">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        References are a one-way hash of the payment provider&apos;s id, so each payment can be checked with us without exposing payment details. Refunded and
        disputed payments stay listed but are crossed out and don&apos;t count toward any rank.
      </p>
    </div>
  );
}

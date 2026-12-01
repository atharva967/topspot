import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { ADMIN_PAGE_SIZE, searchPayments } from "@/server/admin/payments";
import { REGIONS } from "@/server/config/regions";
import { formatMinor } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { field, RefundForm } from "@/components/admin/forms";
import { RegionFlag } from "@/components/ui/region-flag";
import { cn } from "@/lib/cn";

export const metadata = { title: "Payments" };

const STATUS_STYLE: Record<string, string> = {
  succeeded: "text-up",
  failed: "text-down",
  refunded: "text-muted line-through",
  disputed: "text-down font-semibold",
  created: "text-amber-600 dark:text-amber-400",
  expired: "text-faint",
};

export default function PaymentsPage(props: PageProps<"/admin/payments">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Payments searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Payments({ searchParams }: { searchParams: PageProps<"/admin/payments">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  await requireAdmin("/admin/payments");
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const filters = { q: one(sp.q), status: one(sp.status), region: one(sp.region), page: one(sp.page) || "1" };
  const db = getDb();
  const valid = ["", "created", "succeeded", "failed", "expired", "refunded", "disputed"].includes(filters.status) && ["", "in", "global"].includes(filters.region);
  const result = valid ? await searchPayments(db, await getDefaultTenantId(db), filters as never) : { rows: [], total: 0, page: 1 };
  const pages = Math.max(1, Math.ceil(result.total / ADMIN_PAGE_SIZE));
  const link = (page: number) => `/admin/payments?${new URLSearchParams({ ...filters, page: String(page) })}`;

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Payments</h1>
      <p className="mt-1 text-sm text-muted">Search by payer email, listing, ledger reference or provider id. Refunds update ranks when the provider confirms them.</p>

      <form className="mt-5 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="email, listing, ref…" className={cn(field, "min-w-56 flex-1")} />
        <select name="status" defaultValue={filters.status} className={field} aria-label="Status">
          <option value="">Any status</option>
          {["succeeded", "created", "refunded", "disputed", "failed", "expired"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select name="region" defaultValue={filters.region} className={field} aria-label="Board">
          <option value="">Both boards</option>
          <option value="in">India</option>
          <option value="global">Global</option>
        </select>
        <button className="rounded-lg bg-fg px-4 py-1.5 text-sm font-semibold text-bg">Search</button>
      </form>

      <p className="mt-4 text-sm text-muted">{result.total.toLocaleString("en-IN")} {result.total === 1 ? "payment" : "payments"}</p>
      <div className="mt-2 overflow-x-auto rounded-3xl border border-line bg-elev">
        <table className="w-full min-w-[900px] text-sm [&_td]:px-3 [&_th]:px-3">
          <thead className="text-left text-xs text-muted uppercase">
            <tr>
              <th className="px-4 py-3">Created</th>
              <th>Listing</th>
              <th>Payer</th>
              <th>Type</th>
              <th>Status</th>
              <th className="text-right">Amount</th>
              <th className="px-4">Refs</th>
              <th className="px-4">Action</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((p) => (
              <tr key={p.id} className="border-t border-line align-top">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">{new Date(p.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                <td className="max-w-[180px] truncate py-2.5">
                  <Link href={`/admin/listings?q=${encodeURIComponent(p.listing.slug)}`} className="hover:underline">
                    {p.listing.title}
                  </Link>
                  {p.listing.status !== "live" && <span className="ml-1 text-xs text-faint">({p.listing.status})</span>}
                </td>
                <td className="max-w-[180px] truncate py-2.5">{p.email}</td>
                <td className="py-2.5">{p.kind}</td>
                <td className={cn("py-2.5", STATUS_STYLE[p.status])}>{p.status}</td>
                <td className="tabular py-2.5 text-right font-mono whitespace-nowrap">
                  <RegionFlag region={p.region} /> {formatMinor(p.amountMinor, REGIONS[p.region])}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-muted">
                  {p.ledgerRef && <div>ref {p.ledgerRef}</div>}
                  {p.providerPaymentId && (
                    <div title={p.providerPaymentId}>
                      {p.provider} {p.providerPaymentId.slice(0, 14)}
                    </div>
                  )}
                </td>
                <td className="px-4 py-2">{p.status === "succeeded" ? <RefundForm paymentId={p.id} /> : <span className="text-xs text-faint">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="mt-4 flex justify-between text-sm">
          {result.page > 1 ? <Link href={link(result.page - 1)}>← Newer</Link> : <span />}
          <span className="text-muted">
            Page {result.page} of {pages}
          </span>
          {result.page < pages ? <Link href={link(result.page + 1)}>Older →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}

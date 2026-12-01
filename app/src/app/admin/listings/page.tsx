import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ExternalLink, Flag, ShieldAlert } from "lucide-react";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { LISTINGS_PAGE_SIZE, listCategoriesWithCounts, searchListings } from "@/server/admin/settings";
import { REGIONS } from "@/server/config/regions";
import { formatMinor } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { AdminListingEditForm, field, ModerationForm } from "@/components/admin/forms";
import { RegionFlag } from "@/components/ui/region-flag";
import { cn } from "@/lib/cn";

export const metadata = { title: "Listings" };

export default function ListingsPage(props: PageProps<"/admin/listings">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Listings searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Listings({ searchParams }: { searchParams: PageProps<"/admin/listings">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  await requireAdmin("/admin/listings");
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const filters = { q: one(sp.q), status: one(sp.status), page: one(sp.page) || "1" };
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const valid = ["", "pending", "live", "hidden", "rejected"].includes(filters.status);
  const [result, cats] = await Promise.all([
    valid ? searchListings(db, tenantId, filters as never) : Promise.resolve({ rows: [], total: 0, page: 1 }),
    listCategoriesWithCounts(db, tenantId),
  ]);
  const pages = Math.max(1, Math.ceil(result.total / LISTINGS_PAGE_SIZE));
  const link = (page: number) => `/admin/listings?${new URLSearchParams({ ...filters, page: String(page) })}`;

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Listings</h1>
      <p className="mt-1 text-sm text-muted">Fix text, hide, restore or remove. Ranks and money can&apos;t be edited here — only payments change them.</p>

      <form className="mt-5 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={filters.q} placeholder="title, slug, url or owner email" className={cn(field, "min-w-56 flex-1")} />
        <select name="status" defaultValue={filters.status} className={field} aria-label="Status">
          <option value="">Any status</option>
          {["live", "hidden", "rejected", "pending"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button className="rounded-lg bg-fg px-4 py-1.5 text-sm font-semibold text-bg">Search</button>
      </form>

      <p className="mt-4 text-sm text-muted">{result.total.toLocaleString("en-IN")} {result.total === 1 ? "listing" : "listings"}</p>
      <ul className="mt-2 space-y-3">
        {result.rows.map((l) => (
          <li key={l.id} className="rounded-3xl border border-line bg-elev p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/p/${l.slug}`} className="font-semibold hover:underline">
                {l.title}
              </Link>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", l.status === "live" ? "bg-up/10 text-up" : "bg-sunken text-muted")}>{l.status}</span>
              {l.flagged && (
                <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="size-3" /> flagged
                </span>
              )}
              {l.openReports > 0 && (
                <Link href="/admin/moderation" className="inline-flex items-center gap-1 text-xs text-down">
                  <Flag className="size-3" /> {l.openReports} open report{l.openReports === 1 ? "" : "s"}
                </Link>
              )}
              <span className="ml-auto text-xs text-muted">
                {l.totals.map((t) => (
                  <span key={t.region} className="ml-2">
                    <RegionFlag region={t.region} /> {formatMinor(t.totalMinor, REGIONS[t.region])}
                  </span>
                ))}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all hover:text-fg">
                {l.url} <ExternalLink className="size-3" />
              </a>{" "}
              · owner {l.ownerEmail}
              <Link href={`/admin/payments?q=${encodeURIComponent(l.slug)}`} className="ml-2 underline">
                payments
              </Link>
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-muted hover:text-fg">Edit / moderate</summary>
              <div className="mt-3 grid gap-4">
                <AdminListingEditForm listing={l} categories={cats} />
                <ModerationForm listingId={l.id} status={l.status} />
              </div>
            </details>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav className="mt-4 flex justify-between text-sm">
          {result.page > 1 ? <Link href={link(result.page - 1)}>← Previous</Link> : <span />}
          <span className="text-muted">
            Page {result.page} of {pages}
          </span>
          {result.page < pages ? <Link href={link(result.page + 1)}>Next →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}

import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ExternalLink, Flag, ShieldAlert } from "lucide-react";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { getModerationQueue, listBannedHosts, REPORT_REASONS, type ReportReason } from "@/server/admin/moderation";
import { REGIONS } from "@/server/config/regions";
import { hostChain } from "@/server/listings/moderation";
import { formatMinor } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { BanHostForm, ModerationForm, UnbanButton } from "@/components/admin/forms";
import { RegionFlag } from "@/components/ui/region-flag";

export const metadata = { title: "Moderation" };

export default function ModerationPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Queue />
    </Suspense>
  );
}

async function Queue() {
  await connection();
  await requireAdmin("/admin/moderation");
  const db = getDb();
  const [items, banned] = await Promise.all([getModerationQueue(db, await getDefaultTenantId(db)), listBannedHosts(db)]);

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Moderation queue</h1>
      <p className="mt-1 text-sm text-muted">
        Listings people reported, and new listings our automatic checks weren&apos;t sure about. Hide = off the boards while you check (money and rank kept). Remove = gone
        for good; tick refund if the listing didn&apos;t break the rules.
      </p>

      {items.length === 0 ? (
        <div className="mt-8 rounded-3xl border-2 border-dashed border-line p-10 text-center text-muted">All clear — nothing waiting for review.</div>
      ) : (
        <ul className="mt-6 space-y-4">
          {items.map((i) => (
            <li key={i.id} className="rounded-3xl border border-line bg-elev p-5">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/p/${i.slug}`} className="font-display text-lg font-bold hover:underline">
                      {i.title}
                    </Link>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.status === "live" ? "bg-up/10 text-up" : "bg-sunken text-muted"}`}>{i.status}</span>
                  </p>
                  <a href={i.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-sm break-all text-muted hover:text-fg">
                    {i.url} <ExternalLink className="size-3" />
                  </a>
                  <p className="mt-1 text-xs text-muted">
                    Owner {i.ownerEmail} · listed {new Date(i.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    {i.totals.map((t) => (
                      <span key={t.region}>
                        {" "}
                        · <RegionFlag region={t.region} /> {formatMinor(t.totalMinor, REGIONS[t.region])}
                      </span>
                    ))}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {i.reports.total > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-down/10 px-2.5 py-1 font-semibold text-down">
                      <Flag className="size-3" /> {i.reports.total} report{i.reports.total === 1 ? "" : "s"}
                    </span>
                  )}
                  {i.flagged && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="size-3" /> auto-flagged
                    </span>
                  )}
                </div>
              </div>

              {i.flagged && i.flagged.reasons.length > 0 && <p className="mt-3 text-sm">Checks said: {i.flagged.reasons.join(" · ")}</p>}
              {i.reports.total > 0 && (
                <div className="mt-3 text-sm">
                  <p className="text-muted">
                    {Object.entries(i.reports.byReason)
                      .map(([r, n]) => `${REPORT_REASONS[r as ReportReason] ?? r} ×${n}`)
                      .join(" · ")}
                  </p>
                  {i.reports.latest
                    .filter((r) => r.details)
                    .map((r, k) => (
                      <blockquote key={k} className="mt-1 border-l-2 border-line pl-2 text-muted italic">
                        {r.details}
                      </blockquote>
                    ))}
                </div>
              )}

              <div className="mt-4 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
                <ModerationForm listingId={i.id} status={i.status} />
                <BanHostForm defaultHost={hostChain(i.url)[0] ?? ""} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="mt-10 rounded-3xl border border-line bg-elev p-5">
        <h2 className="font-display text-lg font-bold">Banned domains</h2>
        <p className="mt-1 text-sm text-muted">New claims from these domains (and their subdomains) are refused; banning also hides their live listings.</p>
        <div className="mt-4">
          <BanHostForm />
        </div>
        {banned.length > 0 && (
          <ul className="mt-4 divide-y divide-line text-sm">
            {banned.map((b) => (
              <li key={b.host} className="flex flex-wrap items-center gap-3 py-2">
                <span className="font-mono">{b.host}</span>
                <span className="flex-1 text-muted">{b.reason}</span>
                <span className="text-xs text-faint">{b.createdAt.toLocaleDateString("en-IN")}</span>
                <UnbanButton host={b.host} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

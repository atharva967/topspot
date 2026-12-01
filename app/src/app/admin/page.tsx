import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { AlertTriangle, Flag, Hourglass, MailWarning, ShieldAlert, Webhook } from "lucide-react";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { getAdminOverview, recentWebhookErrors } from "@/server/admin/payments";
import { REGIONS } from "@/server/config/regions";
import { formatUnits } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { RegionFlag } from "@/components/ui/region-flag";
import { cn } from "@/lib/cn";

export const metadata = { title: "Overview" };

export default function AdminHome() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const admin = await requireAdmin("/admin");
  const db = getDb();
  const [o, hooks] = await Promise.all([getAdminOverview(db, await getDefaultTenantId(db)), recentWebhookErrors(db, 5)]);
  const tiles = [
    { href: "/admin/moderation", icon: Flag, label: "Open reports", value: o.openReports, warn: o.openReports > 0 },
    { href: "/admin/moderation", icon: ShieldAlert, label: "Flagged, not reviewed", value: o.flaggedUnreviewed, warn: o.flaggedUnreviewed > 0 },
    { href: "/admin/payments?status=created", icon: Hourglass, label: "Payments stuck > 5 min (24 h)", value: o.pendingStuck, warn: o.pendingStuck > 0 },
    { href: "/admin/payments?status=disputed", icon: AlertTriangle, label: "Open disputes", value: o.disputesOpen, warn: o.disputesOpen > 0 },
    { href: "#webhooks", icon: Webhook, label: "Webhook errors (7 d)", value: o.webhookErrors7d, warn: o.webhookErrors7d > 0 },
    { href: "/admin", icon: MailWarning, label: "Failed emails (7 d)", value: o.emailFailures7d, warn: o.emailFailures7d > 0 },
  ];

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Overview</h1>
      <p className="mt-1 text-sm text-muted">Signed in as {admin.email} · 2FA verified</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {o.money.map((m) => (
          <div key={m.region} data-region={m.region} className="rounded-3xl border border-line bg-elev p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-muted">
              <RegionFlag region={m.region} /> {REGIONS[m.region].name} revenue
            </p>
            <p className="tabular mt-1 font-mono text-3xl font-bold text-gradient">{formatUnits(m.raisedTodayUnits, REGIONS[m.region])}</p>
            <p className="text-sm text-muted">today · {formatUnits(m.raisedUnits, REGIONS[m.region])} all-time</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className={cn("flex items-center gap-3 rounded-2xl border bg-elev p-4 transition hover:border-line-strong", t.warn ? "border-down/40" : "border-line")}
          >
            <t.icon className={cn("size-5", t.warn ? "text-down" : "text-muted")} />
            <span className="flex-1 text-sm text-muted">{t.label}</span>
            <span className={cn("font-mono text-xl font-bold", t.warn && "text-down")}>{t.value}</span>
          </Link>
        ))}
      </div>

      <section id="webhooks" className="mt-8 rounded-3xl border border-line bg-elev p-5">
        <h2 className="font-display text-lg font-bold">Latest webhook errors</h2>
        {hooks.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None. Every payment event was processed.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {hooks.map((w) => (
              <li key={w.id} className="rounded-xl bg-sunken px-3 py-2">
                <span className="font-mono text-xs text-muted">{w.at.toISOString()}</span> · {w.provider} · {w.type}
                <p className="text-down">{w.error}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

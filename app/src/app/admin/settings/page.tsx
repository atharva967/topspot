import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { listCategoriesWithCounts } from "@/server/admin/settings";
import { getRegionRules } from "@/server/config/region-rules";
import { REGION_CODES, REGIONS } from "@/server/config/regions";
import { getDefaultTenantId } from "@/server/tenant";
import { CategoryForm, RulesForm } from "@/components/admin/forms";
import { RegionFlag } from "@/components/ui/region-flag";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  await connection();
  await requireAdmin("/admin/settings");
  const db = getDb();
  const [rules, cats] = await Promise.all([Promise.all(REGION_CODES.map((r) => getRegionRules(db, r))), listCategoriesWithCounts(db, await getDefaultTenantId(db))]);

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Settings</h1>

      <h2 className="mt-8 font-display text-xl font-bold">Board prices</h2>
      <p className="mt-1 text-sm text-muted">New values apply to the next claim (within 30 seconds on every server). Money already paid is never changed.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {rules.map((r) => (
          <section key={r.code} data-region={r.code} className="rounded-3xl border border-line bg-elev p-5">
            <h3 className="mb-4 flex items-center gap-2 font-semibold">
              <RegionFlag region={r.code} /> {r.name} board ({r.currency})
            </h3>
            <RulesForm
              region={r.code}
              name={r.name}
              symbol={r.currency === "INR" ? "₹" : "$"}
              rules={{ minBidUnits: r.minBidUnits, raiseStepUnits: r.raiseStepUnits, takeFirstAbsUnits: r.takeFirstAbsUnits, takeFirstPct: r.takeFirstPct, maxBidUnits: r.maxBidUnits }}
            />
            <p className="mt-3 text-xs text-faint">
              Code defaults: min {REGIONS[r.code].minBidUnits}, raise {REGIONS[r.code].raiseStepUnits}, #1 +{REGIONS[r.code].takeFirstAbsUnits} / +{REGIONS[r.code].takeFirstPct * 100}%.
              &ldquo;Today&rdquo; resets at midnight {r.timezone === "UTC" ? "UTC" : "IST"} (fixed).
            </p>
          </section>
        ))}
      </div>

      <h2 className="mt-10 font-display text-xl font-bold">Categories</h2>
      <p className="mt-1 text-sm text-muted">Rename, change the emoji or the order. Slugs can&apos;t change (they&apos;re in board URLs). New categories get their own boards.</p>
      <div className="mt-4 rounded-3xl border border-line bg-elev p-5">
        <CategoryForm />
        <ul className="mt-4 divide-y divide-line">
          {cats.map((c) => (
            <li key={c.slug} className="flex flex-wrap items-center gap-3 py-2">
              <span className="w-36 font-mono text-xs text-muted">{c.slug}</span>
              <CategoryForm category={c} />
              <span className="ml-auto text-xs text-faint">{c.listings} live</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-8 text-sm text-muted">
        Banned domains are managed on the Moderation page. Seasonal boards, feature flags and city list changes are planned for Phase 2.
      </p>
    </div>
  );
}

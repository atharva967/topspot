import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BellRing, Eye, ShieldCheck, Trophy } from "lucide-react";
import { getDb } from "@/db/client";
import { legalInfo } from "@/server/config/legal";
import { REGIONS } from "@/server/config/regions";
import { getLedgerTotals } from "@/server/ledger/ledger";
import { formatUnits } from "@/server/money";
import { pageMeta } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";
import { LegalShell } from "@/components/legal/legal-shell";
import { RegionFlag } from "@/components/ui/region-flag";

export const metadata = pageMeta({
  title: "About",
  description: "TopSpot is a transparent pay-to-rank leaderboard for makers in India and worldwide — rank is what you pay, every payment is public, clicks are real.",
  path: "/about",
});

const PRINCIPLES = [
  { icon: Trophy, title: "One rule", text: "Rank is the total paid. No algorithm, no favourites — the same rule for everyone." },
  { icon: Eye, title: "Everything public", text: "Every payment is on the public ledger and every listing shows its real clicks and cost per click." },
  { icon: BellRing, title: "Fair fights", text: "Outbid alerts with a one-tap retake link, so nobody loses #1 without knowing." },
  { icon: ShieldCheck, title: "Brand-safe", text: "Listings are checked and moderated, links are marked as sponsored, and scams get removed." },
];

export default function AboutPage() {
  const l = legalInfo();
  return (
    <LegalShell
      active="/about"
      title="About TopSpot"
      updated={false}
      intro={
        <p>
          TopSpot is a public leaderboard for makers: startups, apps, newsletters and creators pay to be seen, and the biggest total is #1. It&apos;s fun, it&apos;s honest, and
          it works in India with UPI.
        </p>
      }
    >
      <Suspense fallback={<div className="h-28 animate-pulse rounded-3xl bg-sunken" />}>
        <LiveStats />
      </Suspense>

      <div className="not-prose mt-8 grid gap-4 sm:grid-cols-2">
        {PRINCIPLES.map((p) => (
          <div key={p.title} className="rounded-3xl border border-line bg-elev p-5">
            <p className="flex items-center gap-2 font-semibold">
              <p.icon className="size-4 text-accent" /> {p.title}
            </p>
            <p className="mt-1 text-sm text-muted">{p.text}</p>
          </div>
        ))}
      </div>

      <h2>Who runs it</h2>
      <p>
        TopSpot is operated by {l.company}. Questions, ideas or partnership requests: <a href={`mailto:${l.email}`}>{l.email}</a>.
      </p>
      <p>
        Read the <Link href="/rules">Rules</Link>, the <Link href="/faq">FAQ</Link>, or go claim a spot on the <Link href="/in">India</Link> or{" "}
        <Link href="/global">Global</Link> board.
      </p>
    </LegalShell>
  );
}

async function LiveStats() {
  await connection();
  const db = getDb();
  const totals = await getLedgerTotals(db, await getDefaultTenantId(db));
  return (
    <div className="not-prose grid gap-4 sm:grid-cols-2">
      {totals.map((t) => (
        <div key={t.region} data-region={t.region} className="rounded-3xl border border-line bg-elev p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-muted">
            <RegionFlag region={t.region} /> {REGIONS[t.region].name} board
          </p>
          <p className="tabular mt-1 font-mono text-3xl font-bold text-gradient">{formatUnits(t.raisedUnits, REGIONS[t.region])}</p>
          <p className="text-sm text-muted">
            raised from {t.payments.toLocaleString("en-IN")} payments ·{" "}
            <Link href={`/ledger?region=${t.region}`} className="underline">
              see the ledger
            </Link>
          </p>
        </div>
      ))}
    </div>
  );
}

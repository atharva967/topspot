import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { REGIONS } from "@/server/config/regions";
import { env } from "@/server/env";
import { formatMinor } from "@/server/money";
import { getPaymentStatus } from "@/server/payments/status";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ListingLogo } from "@/components/ui/logo";
import { BadgeEmbed } from "@/components/badge/badge-embed";
import { badgeEmbed } from "@/server/badge/badge";
import { Celebrate, ShareButtons } from "./share";
import { StatusPoller } from "./status-poller";

/** prd F-15: confirmed rank, celebration, share, alerts note. */
export default function SuccessPage(props: PageProps<"/success">) {
  return (
    <Suspense fallback={<p className="mx-auto mt-24 max-w-lg px-4">Confirming your payment…</p>}>
      <Result searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Result({ searchParams }: { searchParams: PageProps<"/success">["searchParams"] }) {
  const pid = String((await searchParams).pid ?? "");
  await connection();
  const view = await getPaymentStatus(getDb(), pid);
  if (!view) notFound();
  const region = REGIONS[view.region];
  const listingUrl = `${env().APP_URL}/p/${view.listing.slug}`;

  let body: React.ReactNode;
  if (view.status === "created") body = <StatusPoller pid={pid} />;
  else if (view.status === "failed" || view.status === "expired")
    body = (
      <div className="text-center">
        <h1 className="font-display text-3xl font-extrabold">Payment didn&apos;t go through</h1>
        <p className="mt-2 text-muted">Nothing was charged and your rank is unchanged.</p>
        <Link href={`/${view.region}#claim`} className="mt-6 inline-flex rounded-xl bg-fg px-5 py-3 font-semibold text-bg">
          Try again
        </Link>
      </div>
    );
  else {
    const best = view.boards[0];
    const rank = best?.rank ?? view.ranks?.allTime;
    const shareText = `${view.listing.title} is #${rank ?? "–"} on the TopSpot ${best?.label ?? `${region.name} board`} 🏆`;
    body = (
      <div className="text-center">
        <Celebrate />
        <p className="text-sm font-semibold tracking-widest text-up uppercase">Payment confirmed</p>
        <div className="mx-auto mt-6 w-full max-w-sm rounded-3xl p-6 shimmer-border shadow-[0_30px_80px_-30px_var(--accent-glow)]">
          <ListingLogo src={view.listing.logoUrl} name={view.listing.title} size={72} className="mx-auto rounded-2xl" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">{view.listing.title}</h1>
          <p className="mt-1 font-display text-6xl font-extrabold text-gradient">#{rank ?? "–"}</p>
          <p className="text-sm text-muted">on the {best?.label ?? `${region.name} board`}</p>
          {view.boards.length > 1 && (
            <p className="mt-2 text-xs text-muted">
              {view.boards
                .slice(1)
                .map((b) => `#${b.rank} ${b.label}`)
                .join(" · ")}
            </p>
          )}
          <p className="tabular mt-3 font-mono text-sm text-muted">You paid {formatMinor(view.amountMinor, region)}</p>
        </div>
        <ShareButtons url={listingUrl} text={shareText} />
        <p className="mt-6 text-sm text-muted">🔔 We&apos;ll email you the moment someone passes you, with a one-tap link to win the spot back.</p>
        <section className="mx-auto mt-8 max-w-lg rounded-3xl border border-line bg-elev p-5">
          <h2 className="text-left font-display text-lg font-bold">Show your rank on your site</h2>
          <BadgeEmbed className="mt-3" {...badgeEmbed(env().APP_URL, view.listing.slug, view.listing.title)} />
        </section>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href={`/p/${view.listing.slug}`} className="rounded-xl border border-line px-5 py-2.5 font-semibold hover:border-line-strong">
            View your listing
          </Link>
          <Link href="/dashboard" className="rounded-xl border border-line px-5 py-2.5 font-semibold hover:border-line-strong">
            Clicks &amp; alerts
          </Link>
          <Link href={`/${view.region}`} className="rounded-xl bg-fg px-5 py-2.5 font-semibold text-bg">
            Back to the board
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div data-region={view.region} className="flex min-h-full flex-1 flex-col">
      <SiteHeader region={view.region} />
      <main className="relative flex-1">
        <div className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" aria-hidden />
        <div className="mx-auto w-full max-w-2xl px-4 py-14">{body}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

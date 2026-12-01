import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowUpRight, CalendarDays, Crown, MapPin, MousePointerClick, Repeat, Trophy } from "lucide-react";
import { cpc } from "@/lib/format";
import { getDb } from "@/db/client";
import { getListingMeta, getListingView } from "@/server/boards/listing-view";
import { CITY_NAMES, REGIONS, type CitySlug } from "@/server/config/regions";
import { formatUnits } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { pageMeta, siteUrl } from "@/server/seo/seo";
import { JsonLd } from "@/components/seo/json-ld";
import { ReportButton } from "@/components/listing/report-button";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ListingLogo } from "@/components/ui/logo";
import { RankSparkline } from "@/components/listing/rank-sparkline";
import { RegionFlag } from "@/components/ui/region-flag";

async function load(slug: string) {
  const db = getDb();
  return getListingView(db, await getDefaultTenantId(db), slug);
}

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  await connection(); // DB access in metadata is request-time data
  const db = getDb();
  const m = await getListingMeta(db, await getDefaultTenantId(db), slug);
  if (!m) return { title: "Listing not found", robots: { index: false } };
  return pageMeta({
    title: m.rank && m.region ? `${m.title} is #${m.rank} on TopSpot ${REGIONS[m.region].name}` : m.title,
    description: m.tagline ?? `${m.title} on the TopSpot leaderboard.`,
    path: `/p/${slug}`,
  });
}

/** Structured data: breadcrumbs, the listed organisation (websites only) and the "how to outrank" FAQ. */
function listingJsonLd(l: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const base = siteUrl();
  const primary = l.regions[0];
  const main = primary?.ranks[0];
  const rules = primary ? REGIONS[primary.region] : null;
  const fmt = (n: number) => (rules ? formatUnits(n, rules) : String(n));
  const data: Record<string, unknown>[] = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        ...(primary ? [{ "@type": "ListItem", position: 1, name: `${REGIONS[primary.region].name} board`, item: `${base}/${primary.region}` }] : []),
        { "@type": "ListItem", position: primary ? 2 : 1, name: l.title, item: `${base}/p/${l.slug}` },
      ],
    },
  ];
  if (l.kind === "web") {
    data.push({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: l.title,
      url: l.url,
      ...(l.description || l.tagline ? { description: l.description ?? l.tagline } : {}),
      ...(l.logoUrl ? { logo: l.logoUrl } : {}),
    });
  }
  if (primary && main && rules) {
    data.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: `What rank does ${l.title} hold on TopSpot?`,
          acceptedAnswer: { "@type": "Answer", text: `${l.title} has paid ${fmt(primary.totalUnits)} to rank #${main.rank} of ${main.of} on the TopSpot ${rules.name} board.` },
        },
        {
          "@type": "Question",
          name: `How much does it cost to outrank ${l.title}?`,
          acceptedAnswer: { "@type": "Answer", text: `A new listing with a total of ${fmt(main.toOutrankUnits)} or more would rank above ${l.title} right now.` },
        },
      ],
    });
  }
  return data;
}

export default function ListingPage({ params }: PageProps<"/p/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto mt-20 h-64 w-full max-w-4xl animate-pulse rounded-3xl bg-sunken" />}>
      <Listing params={params} />
    </Suspense>
  );
}

async function Listing({ params }: { params: PageProps<"/p/[slug]">["params"] }) {
  const { slug } = await params;
  await connection();
  const l = await load(slug);
  if (!l) notFound();
  const primary = l.regions[0]?.region ?? "global";

  return (
    <div data-region={primary} className="flex min-h-full flex-1 flex-col">
      <JsonLd data={listingJsonLd(l)} />
      <SiteHeader region={primary} />
      <main className="relative flex-1">
        <div className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" aria-hidden />
        <div className="mx-auto w-full max-w-4xl px-4 pt-10">
          <nav className="text-sm text-muted">
            <Link href={`/${primary}`} className="hover:text-fg">
              {REGIONS[primary].name} board
            </Link>
            {l.category && (
              <>
                {" / "}
                <Link href={`/${primary}/c/${l.category.slug}`} className="hover:text-fg">
                  {l.category.name}
                </Link>
              </>
            )}
          </nav>

          <section className="mt-4 rounded-3xl border border-line bg-elev p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <ListingLogo src={l.logoUrl} name={l.title} size={80} className="rounded-2xl" />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{l.title}</h1>
                {l.tagline && <p className="mt-1 text-lg text-muted">{l.tagline}</p>}
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                  {l.category && (
                    <span>
                      {l.category.emoji} {l.category.name}
                    </span>
                  )}
                  {l.city && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" />
                      {CITY_NAMES[l.city as CitySlug] ?? l.city}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="size-3.5" /> listed {new Date(l.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </p>
              </div>
              <a
                href={`/go/${l.slug}`}
                target="_blank"
                rel="sponsored noopener"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-fg px-5 py-3 font-semibold text-bg transition hover:opacity-90"
              >
                Visit {new URL(l.url).hostname.replace(/^www\./, "")} <ArrowUpRight className="size-4" />
              </a>
            </div>
          </section>

          {l.regions.map((r) => {
            const rules = REGIONS[r.region];
            const fmt = (n: number) => formatUnits(n, rules);
            const main = r.ranks[0];
            return (
              <section key={r.region} data-region={r.region} className="mt-8">
                <h2 className="font-display text-2xl font-bold">
                  <RegionFlag region={r.region} className="h-4 w-6" /> {rules.name} board
                </h2>
                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {r.ranks.map((rk) => (
                    <div key={rk.boardKey} className="rounded-2xl border border-line bg-elev p-4">
                      <p className="text-xs text-muted">{rk.label}</p>
                      <p className="mt-1 font-display text-3xl font-extrabold">
                        #{rk.rank}
                        <span className="ml-1 text-base font-semibold text-faint">of {rk.of}</span>
                      </p>
                      <p className="tabular font-mono text-sm text-muted">{fmt(rk.scoreUnits)}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_1fr]">
                  <div className="rounded-2xl border border-line bg-elev p-5">
                    <dl className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <dt className="flex items-center gap-1 text-muted">
                          <Trophy className="size-3.5" /> Total paid
                        </dt>
                        <dd className="tabular mt-0.5 font-mono text-xl font-bold">{fmt(r.totalUnits)}</dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1 text-muted">
                          <Repeat className="size-3.5" /> Raised
                        </dt>
                        <dd className="mt-0.5 text-xl font-bold">{r.timesRaised}×</dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1 text-muted">
                          <Crown className="size-3.5" /> Took #1
                        </dt>
                        <dd className="mt-0.5 text-xl font-bold">{r.timesTookFirst}×</dd>
                      </div>
                      <div title="Real visitor clicks (bots and repeat clicks within 30 min are not counted)">
                        <dt className="flex items-center gap-1 text-muted">
                          <MousePointerClick className="size-3.5" /> Clicks
                        </dt>
                        <dd className="mt-0.5 text-xl font-bold">
                          {r.clicks.toLocaleString("en-IN")}
                          {r.cpcUnits !== null && <span className="ml-1.5 text-sm font-semibold text-muted">· {cpc(r.cpcUnits, r.region)}/click</span>}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-5">
                      <p className="mb-1 text-xs text-muted">Rank history · all-time</p>
                      <RankSparkline points={r.history} />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-line bg-elev p-5">
                    <h3 className="font-semibold">Around {l.title}</h3>
                    <ol className="mt-3 space-y-1.5 text-sm">
                      {[...r.neighbours, ...(main ? [{ rank: main.rank, slug: l.slug, title: l.title, scoreUnits: main.scoreUnits }] : [])]
                        .sort((a, b) => a.rank - b.rank)
                        .map((n) => (
                          <li key={n.slug} className={n.slug === l.slug ? "rounded-lg bg-accent-soft px-2 py-1 font-semibold" : "px-2 py-1"}>
                            <Link href={`/p/${n.slug}`} className="flex justify-between gap-2 hover:underline">
                              <span className="truncate">
                                #{n.rank} {n.title}
                              </span>
                              <span className="tabular font-mono">{fmt(n.scoreUnits)}</span>
                            </Link>
                          </li>
                        ))}
                    </ol>
                    {main && (
                      <Link
                        href={`/${r.region}?amount=${main.toOutrankUnits}#claim`}
                        className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-accent to-accent-2 px-4 py-2.5 text-sm font-semibold text-accent-fg"
                      >
                        {main.rank === 1 ? `Take #1 from ${l.title} for ${fmt(main.toOutrankUnits)}` : `Outrank ${l.title} for ${fmt(main.toOutrankUnits)}`}
                      </Link>
                    )}
                  </div>
                </div>

                {main && (
                  <div className="mt-4 rounded-2xl border border-line bg-elev p-5 text-sm">
                    <h3 className="font-semibold">What rank does {l.title} hold on TopSpot?</h3>
                    <p className="mt-1 text-muted">
                      {l.title} has paid {fmt(r.totalUnits)} to rank #{main.rank} of {main.of} on the {rules.name} board.
                    </p>
                    <h3 className="mt-4 font-semibold">How do I outrank {l.title}?</h3>
                    <p className="mt-1 text-muted">
                      A new listing with a total of {fmt(main.toOutrankUnits)} or more would rank above {l.title} right now. Rank is assigned when the payment confirms.
                    </p>
                  </div>
                )}
              </section>
            );
          })}
          <div className="mt-10 border-t border-line pt-4">
            <p className="mb-2 text-xs text-faint">Paid placement — TopSpot doesn&apos;t endorse listings. See something wrong?</p>
            <ReportButton slug={l.slug} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

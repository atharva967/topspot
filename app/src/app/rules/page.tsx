import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getRegionRules } from "@/server/config/region-rules";
import { REGION_CODES, REGIONS } from "@/server/config/regions";
import { formatUnits } from "@/server/money";
import { pageMeta } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";
import { RegionFlag } from "@/components/ui/region-flag";

export const metadata = pageMeta({
  title: "Rules",
  description: "How TopSpot ranks listings: rank is what you pay, ties go to whoever got there first, current prices, the daily board, what can be listed and how clicks are counted.",
  path: "/rules",
});

export default function RulesPage() {
  return (
    <LegalShell
      active="/rules"
      title="The rules"
      intro={
        <p>
          One rule decides everything: <b className="text-fg">rank is the total paid</b>. No algorithm, no favourites, no hidden fees. These rules are part of our{" "}
          <Link href="/terms" className="text-accent underline">
            Terms
          </Link>
          .
        </p>
      }
    >
      <h2 id="ranking">1. How ranking works</h2>
      <ul>
        <li>
          Each board ranks listings by the <strong>total amount paid</strong> for them on that board. Pay more than the listing above you and you move above it.
        </li>
        <li>
          <strong>Ties</strong>: if two listings have the same total, the one that reached that total first ranks higher.
        </li>
        <li>
          Your rank is set when your payment is <strong>confirmed</strong> by the payment provider (usually seconds). If someone else pays in the meantime, you get the rank your
          total actually reaches.
        </li>
        <li>The India board (₹) and the Global board ($) are separate: money paid on one doesn&apos;t count on the other.</li>
      </ul>

      <h2 id="boards">2. The boards</h2>
      <ul>
        <li>
          <strong>All-time</strong> — everything ever paid for a listing on that board. It never expires.
        </li>
        <li>
          <strong>Today</strong> — only payments confirmed today. It resets at midnight: India Standard Time for the India board, UTC for the Global board. A payment counts for
          the day it&apos;s confirmed.
        </li>
        <li>
          <strong>Category</strong> and <strong>city</strong> boards (cities: India only) rank the same totals within one category or city.
        </li>
        <li>
          <strong>Daily archive</strong> — each finished day is frozen and kept as its own page.
        </li>
      </ul>

      <h2 id="prices">3. Prices</h2>
      <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-sunken" />}>
        <Prices />
      </Suspense>
      <ul>
        <li>
          <strong>Raising</strong>: choose your new total; you only pay the difference.
        </li>
        <li>
          <strong>Taking #1</strong> costs the current #1&apos;s total plus the fixed amount or the percentage shown above, whichever is more. The exact price is always shown
          before you pay.
        </li>
        <li>Prices can change for future payments; payments already made are never affected.</li>
      </ul>

      <h2 id="content">4. What can be listed</h2>
      <p>Websites, apps (App Store / Google Play), GitHub projects, newsletters and creators&apos; social profiles — if you own them or may promote them. Not allowed:</p>
      <ul>
        <li>Adult or sexual content, escort services</li>
        <li>Gambling, betting, &ldquo;satta&rdquo;/matka, casinos</li>
        <li>Scams: guaranteed returns, &ldquo;double your money&rdquo;, fake giveaways or airdrops, wallet-drainers</li>
        <li>Malware, phishing or deceptive downloads</li>
        <li>Illegal goods or services, weapons, drugs</li>
        <li>Hate, harassment, or content that endangers people</li>
        <li>Impersonating another person or brand; misleading names or claims</li>
        <li>Chat-group invite links (Telegram, WhatsApp, Discord…) and link shorteners hiding the destination</li>
        <li>Broken or parked links</li>
      </ul>
      <p>
        Listings are checked automatically when they&apos;re created and anyone can <strong>report</strong> one (link at the bottom of every listing page). We may hide a listing
        while we review it and remove listings that break these rules. See the <Link href="/refunds">Refund Policy</Link> for what happens to the money.
      </p>

      <h2 id="clicks">5. How clicks are counted</h2>
      <ul>
        <li>A click is counted when someone follows a listing&apos;s &ldquo;Visit&rdquo; link on TopSpot.</li>
        <li>Bots and link previewers (e.g. when a link is shared in a chat app) are not counted.</li>
        <li>The same visitor clicking again within 30 minutes counts once.</li>
        <li>Cost per click = total paid on a board ÷ clicks from that board. Clicks are not guaranteed.</li>
      </ul>

      <h2 id="alerts">6. Outbid alerts</h2>
      <p>
        If you pay for a listing, we email you when someone takes #1 from you, takes today&apos;s #1, or pushes you out of the top 3 (you can change this, including top 10 or
        off, in your dashboard). At most one alert per board every 10 minutes. Each alert has a one-tap &ldquo;Retake&rdquo; link with the live price.
      </p>

      <h2 id="transparency">7. Transparency</h2>
      <p>
        Every payment is listed on the <Link href="/ledger">public ledger</Link> (without emails), and the &ldquo;raised&rdquo; numbers on the boards add up from it. Links to
        listings are marked as sponsored. Listings are paid placement, not endorsements.
      </p>
    </LegalShell>
  );
}

async function Prices() {
  await connection();
  const db = getDb();
  const rules = await Promise.all(REGION_CODES.map((r) => getRegionRules(db, r)));
  return (
    <table>
      <thead>
        <tr>
          <th>Board</th>
          <th>New listing from</th>
          <th>Raise by at least</th>
          <th>Taking #1</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.code}>
            <td className="whitespace-nowrap">
              <RegionFlag region={r.code} /> {REGIONS[r.code].name}
            </td>
            <td>{formatUnits(r.minBidUnits, r)}</td>
            <td>{formatUnits(r.raiseStepUnits, r)}</td>
            <td>
              current #1 + {formatUnits(r.takeFirstAbsUnits, r)} or +{Math.round(r.takeFirstPct * 1000) / 10}%, whichever is more
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

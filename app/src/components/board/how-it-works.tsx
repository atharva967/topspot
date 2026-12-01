import { BellRing, BarChart3, Link2, Trophy } from "lucide-react";
import { getDb } from "@/db/client";
import { getRegionRules } from "@/server/config/region-rules";
import type { RegionCode } from "@/server/config/regions";
import { formatUnits } from "@/server/money";

export async function HowItWorks({ region }: { region: RegionCode }) {
  const r = await getRegionRules(getDb(), region);
  const fmt = (n: number) => formatUnits(n, r);
  const steps = [
    { icon: Link2, title: "Paste your link", text: "Website, app, GitHub or @handle. We pull your logo and tagline." },
    {
      icon: Trophy,
      title: "Pay to rank",
      text: `From ${fmt(r.minBidUnits)}. Rank is your total paid. To take #1, pay ${fmt(r.takeFirstAbsUnits)} or 5% more than the leader, whichever is higher.`,
    },
    { icon: BellRing, title: "Get outbid alerts", text: "We tell you the moment someone passes you, with a one-tap link to win the spot back." },
    { icon: BarChart3, title: "See what you got", text: "Clicks, cost per click and rank history for every listing. No black box." },
  ];
  return (
    <section id="how" className="mt-20 scroll-mt-24">
      <h2 className="font-display text-3xl font-extrabold tracking-tight">How TopSpot works</h2>
      <p className="mt-2 text-muted">
        One rule: rank is what you pay. {region === "in" ? "Pay with UPI, RuPay or any Indian card." : "Pay with any card, Apple Pay or Google Pay."} Raising your rank only charges the difference.
      </p>
      <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="rounded-3xl border border-line bg-elev p-5">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
              <s.icon className="size-5" />
            </span>
            <h3 className="mt-4 font-semibold">
              <span className="text-faint">{i + 1}.</span> {s.title}
            </h3>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

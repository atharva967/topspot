import Link from "next/link";
import { pageMeta, siteUrl } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata = pageMeta({
  title: "FAQ",
  description: "Answers about TopSpot: how ranking works, paying with UPI or card, raising, the daily board, refunds, clicks, outbid alerts and the rank badge.",
  path: "/faq",
});

/** Plain-text answers (also used for the FAQPage structured data). */
const FAQ: { q: string; a: string; more?: { href: string; label: string } }[] = [
  {
    q: "What is TopSpot?",
    a: "A public leaderboard where products, websites and creators are ranked by how much was paid for them. Pay more than the listing above you and you move above it. There's an India board (₹, UPI) and a Global board ($).",
  },
  { q: "How is rank decided?", a: "Only by the total paid on that board. Ties go to whoever reached the amount first. There's no algorithm and no hidden fee.", more: { href: "/rules", label: "Rules" } },
  {
    q: "How do I list my product?",
    a: "Paste your website, app link, GitHub repo or @handle into the box at the top of a board, pick a category, choose an amount and pay. Your listing appears as soon as the payment is confirmed — usually within seconds.",
  },
  {
    q: "How can I pay?",
    a: "India board: UPI, RuPay and Indian cards. Global board: international cards, Apple Pay and Google Pay. Payments are processed securely by Dodo Payments; we never see your card or UPI details.",
  },
  {
    q: "I'm already listed. Do I pay the full amount again to move up?",
    a: "No. Choose your new total and you only pay the difference.",
  },
  {
    q: "What does it cost to take #1?",
    a: "The current #1's total plus a small step (₹200 / $5 or 5%, whichever is more). The exact price is always shown in the claim box before you pay.",
    more: { href: "/rules#prices", label: "Current prices" },
  },
  {
    q: "What is the Today board?",
    a: "A board that only counts payments confirmed today. It resets at midnight (IST for India, UTC for Global), so anyone can be #1 today with a smaller amount.",
  },
  {
    q: "Do I get a refund if someone outbids me?",
    a: "No — being outbid is part of the game. You get a full refund if we remove a listing that followed the rules, or if you were charged by mistake.",
    more: { href: "/refunds", label: "Refund Policy" },
  },
  {
    q: "How will I know if someone passes me?",
    a: "We email you an outbid alert with a one-tap Retake link showing the live price. You can choose which alerts you get (or turn them off) in your dashboard.",
  },
  {
    q: "Are the clicks real?",
    a: "Clicks are counted when someone follows your Visit link. Bots and link previewers are filtered out, and the same visitor clicking again within 30 minutes counts once. You see clicks and cost per click in your dashboard.",
  },
  {
    q: "How do I see my stats or edit my listing?",
    a: "Log in with the email you paid with (no password — we email you a login link). Your dashboard shows clicks, cost per click, rank history and alert settings, and lets you edit your listing.",
    more: { href: "/login", label: "Log in" },
  },
  {
    q: "Can I show my rank on my website?",
    a: "Yes. Your dashboard and the payment success page have a live rank badge you can paste into your site or GitHub README.",
  },
  {
    q: "Is a listing an endorsement by TopSpot?",
    a: "No. Every listing is paid placement — an advertisement. We check listings against our rules, but always check a product yourself before buying.",
  },
  {
    q: "Where can I see where the money goes?",
    a: "Every payment is on the public ledger, with an anonymous reference for each. The raised numbers on the boards add up from it. Emails are never shown.",
    more: { href: "/ledger", label: "Public ledger" },
  },
  {
    q: "I found a scam or something inappropriate. What do I do?",
    a: "Use the Report link at the bottom of the listing's page. A moderator reviews every report.",
  },
  {
    q: "How do I delete my data?",
    a: "Log in, open My listings, and use Your data to download or delete it. Payment records are kept as long as tax law requires.",
    more: { href: "/privacy#rights", label: "Privacy" },
  },
];

export default function FaqPage() {
  const base = siteUrl();
  return (
    <LegalShell active="/faq" title="Questions & answers" updated={false}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          url: `${base}/faq`,
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      <div className="not-prose divide-y divide-line rounded-3xl border border-line bg-elev">
        {FAQ.map((f, i) => (
          <details key={f.q} className="group px-5 py-4" open={i < 3}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
              {f.q}
              <span aria-hidden className="mt-0.5 text-muted transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-2 text-muted">
              {f.a}{" "}
              {f.more && (
                <Link href={f.more.href} className="text-accent underline underline-offset-2">
                  {f.more.label}
                </Link>
              )}
            </p>
          </details>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted">
        Still stuck? <Link href="/contact">Contact us</Link>.
      </p>
    </LegalShell>
  );
}

import Link from "next/link";
import { CircleCheck, CircleX } from "lucide-react";
import { legalInfo } from "@/server/config/legal";
import { pageMeta } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";

export const metadata = pageMeta({
  title: "Refund Policy",
  description: "When TopSpot refunds a payment (and when it doesn't): no refund for being outbid, a full refund if we remove a listing that followed the rules.",
  path: "/refunds",
});

export default function RefundsPage() {
  const l = legalInfo();
  return (
    <LegalShell
      active="/refunds"
      title="Refund Policy"
      intro={<p>Being outbid is part of the game, so it&apos;s never refunded. If we make a mistake or remove a listing that followed the rules, you get your money back.</p>}
    >
      <div className="not-prose grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-up/30 bg-up/5 p-4">
          <p className="flex items-center gap-2 font-semibold text-up">
            <CircleCheck className="size-5" /> Full refund
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>We remove or reject a listing that didn&apos;t break the rules</li>
            <li>A payment arrives for a listing that fails our review</li>
            <li>You were charged twice for the same checkout</li>
            <li>You were charged but the payment never counted because of an error on our side</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-down/30 bg-down/5 p-4">
          <p className="flex items-center gap-2 font-semibold text-down">
            <CircleX className="size-5" /> No refund
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>Someone outbids you, now or later</li>
            <li>Your rank is lower than expected because others paid at the same time</li>
            <li>Fewer clicks or results than you hoped for</li>
            <li>You change your mind after the payment is confirmed</li>
            <li>The listing is removed because it broke the rules</li>
          </ul>
        </div>
      </div>

      <h2 id="hidden">Hidden while under review</h2>
      <p>
        If a listing is hidden while we review a report, its payments and rank are kept. If the review clears it, it comes back at the same rank; if it&apos;s removed and
        didn&apos;t break the rules, you get a full refund.
      </p>

      <h2 id="how">How to ask for a refund</h2>
      <ol>
        <li>
          Email <a href={`mailto:${l.email}`}>{l.email}</a> within 30 days of the payment, from the email you paid with.
        </li>
        <li>
          Include the listing and the payment&apos;s ledger reference (it&apos;s on your receipt, your <Link href="/dashboard">dashboard</Link> and the{" "}
          <Link href="/ledger">public ledger</Link>).
        </li>
        <li>We reply within 2 business days.</li>
      </ol>
      <p>
        Approved refunds go back to the original payment method through Dodo Payments, our payment provider. Banks usually show them within 5–10 business days. Refunded
        amounts are removed from the listing&apos;s total, so its rank updates when the refund is confirmed.
      </p>

      <h2 id="disputes">Chargebacks and disputes</h2>
      <p>
        If you dispute a payment with your bank, the amount stops counting toward the listing&apos;s rank while the dispute is open. Please contact us first — it&apos;s
        faster for everyone.
      </p>

      <h2 id="law">Your legal rights</h2>
      <p>
        This policy doesn&apos;t limit any refund rights you have under consumer law. It&apos;s part of our <Link href="/terms">Terms of Service</Link>.
      </p>
    </LegalShell>
  );
}

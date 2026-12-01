import Link from "next/link";
import { Flag, LifeBuoy, Mail, Scale } from "lucide-react";
import { legalInfo } from "@/server/config/legal";
import { pageMeta } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";

export const metadata = pageMeta({
  title: "Contact",
  description: "Contact TopSpot for help with payments, listings, refunds, data requests and grievances.",
  path: "/contact",
});

export default function ContactPage() {
  const l = legalInfo();
  const card = "rounded-3xl border border-line bg-elev p-5";
  return (
    <LegalShell active="/contact" title="Contact us" updated={false} intro={<p>We read every message and usually reply within one business day.</p>}>
      <div className="not-prose grid gap-4 sm:grid-cols-2">
        <section className={card}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Mail className="size-4 text-accent" /> Help with payments, listings, refunds
          </h2>
          <p className="mt-2 text-sm text-muted">Write from the email you paid with and include the listing and the ledger reference from your receipt.</p>
          <a href={`mailto:${l.email}`} className="mt-3 inline-block font-semibold text-accent underline underline-offset-2">
            {l.email}
          </a>
        </section>
        <section className={card}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Flag className="size-4 text-accent" /> Report a listing
          </h2>
          <p className="mt-2 text-sm text-muted">Scam, malware, adult content or impersonation? Use the &ldquo;Report this listing&rdquo; link at the bottom of its page.</p>
        </section>
        <section className={card}>
          <h2 className="flex items-center gap-2 font-semibold">
            <LifeBuoy className="size-4 text-accent" /> Your data
          </h2>
          <p className="mt-2 text-sm text-muted">
            Download or delete it yourself in <Link href="/dashboard" className="underline">My listings</Link>, or email us for anything else (see{" "}
            <Link href="/privacy#rights" className="underline">
              Privacy
            </Link>
            ).
          </p>
        </section>
        <section className={card}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Scale className="size-4 text-accent" /> Grievance Officer
          </h2>
          <p className="mt-2 text-sm text-muted">
            {l.grievanceOfficer}
            <br />
            {l.company}
            <br />
            {l.address}
            <br />
            <a href={`mailto:${l.email}`} className="underline">
              {l.email}
            </a>
          </p>
          <p className="mt-2 text-xs text-faint">Acknowledged within 48 hours, resolved within 30 days.</p>
        </section>
      </div>
    </LegalShell>
  );
}

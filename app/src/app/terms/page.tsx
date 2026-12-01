import Link from "next/link";
import { legalInfo } from "@/server/config/legal";
import { pageMeta } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";

export const metadata = pageMeta({
  title: "Terms of Service",
  description: "The agreement for using TopSpot: paid placement on public leaderboards, payments, refunds, content rules and your rights.",
  path: "/terms",
});

export default function TermsPage() {
  const l = legalInfo();
  return (
    <LegalShell
      active="/terms"
      title="Terms of Service"
      intro={
        <p>
          These terms are the agreement between you and {l.company} for using TopSpot. The short version: you pay to rank, ranking follows the public{" "}
          <Link href="/rules" className="text-accent underline">
            Rules
          </Link>
          , listings are <b className="text-fg">paid placement, not endorsements</b>, and you don&apos;t get money back for being outbid.
        </p>
      }
    >
      <h2 id="who">1. Who we are</h2>
      <p>
        TopSpot (the &ldquo;Service&rdquo;) is operated by <strong>{l.company}</strong>, {l.address} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). Contact:{" "}
        <a href={`mailto:${l.email}`}>{l.email}</a>.
      </p>

      <h2 id="service">2. What TopSpot is</h2>
      <p>
        TopSpot runs public leaderboards where websites, apps, products and creators (&ldquo;listings&rdquo;) are ranked by the total amount paid for them. There is a
        Global board (in US dollars) and an India board (in Indian rupees), each with all-time, daily, category and (India) city boards. The exact ranking and pricing rules
        are published on the <Link href="/rules">Rules</Link> page, which forms part of these terms.
      </p>

      <h2 id="eligibility">3. Who can use it</h2>
      <ul>
        <li>You must be at least 18 years old and able to enter a binding contract.</li>
        <li>
          You may only list something you own or are authorised to promote. If you list on behalf of a business, you confirm you are allowed to bind that business to these
          terms.
        </li>
        <li>You must give a working email address; it receives receipts, outbid alerts and login links.</li>
      </ul>

      <h2 id="paid-placement">4. Paid placement, not endorsement</h2>
      <ul>
        <li>Every listing is an advertisement paid for by someone. A high rank means more money was paid, nothing else.</li>
        <li>
          We do not verify, test or endorse listed products, and we are not responsible for them. Links to listings are marked as sponsored. Check any product yourself before
          buying from it.
        </li>
        <li>We do not promise any number of visitors, clicks, sales or results. Click numbers are shown as they are measured (see Rules).</li>
      </ul>

      <h2 id="payments">5. Ranking and payments</h2>
      <ul>
        <li>
          You choose the new total you want for a listing on a board. For an existing listing you pay only the difference. Minimums and the price of taking #1 are shown
          before you pay and on the <Link href="/rules">Rules</Link> page; we may change them for future payments, never for payments already made.
        </li>
        <li>
          Your rank is decided when the payment is confirmed by our payment provider. If someone else pays at the same time, you get the rank your total actually reaches at
          that moment. Ties are won by the listing that reached the amount first.
        </li>
        <li>
          Payments are processed by <strong>Dodo Payments</strong>, which acts as the merchant of record for the transaction. Their terms apply to the payment itself; we never
          see your card or UPI details. Prices may include taxes as shown at checkout.
        </li>
        <li>Paying does not give you ownership of a rank, a board position or any part of TopSpot. Others can always pay more.</li>
      </ul>

      <h2 id="refunds">6. Refunds</h2>
      <p>
        Refunds follow the <Link href="/refunds">Refund Policy</Link>. In short: no refund for being outbid or for a lower rank than hoped; a full refund if we remove a listing
        that didn&apos;t break the rules.
      </p>

      <h2 id="content">7. Your listing and content</h2>
      <ul>
        <li>
          You are responsible for the link and any text, name or logo shown for your listing (including details we fetch from your site). It must be accurate, lawful and follow
          the content rules on the <Link href="/rules#content">Rules</Link> page.
        </li>
        <li>
          You give us a non-exclusive, worldwide, royalty-free licence to display your listing&apos;s name, logo, description and link on TopSpot, in share images, badges,
          social posts about the boards and the public ledger, for as long as the listing is on TopSpot.
        </li>
        <li>We may shorten or reformat text, fetch a logo from your site, or ask you to change something.</li>
      </ul>

      <h2 id="moderation">8. Moderation, hiding and removal</h2>
      <ul>
        <li>
          Listings are checked automatically and anyone can report one. We may hide a listing while we review it (its payments and rank are kept), and remove listings that
          break these terms or the content rules, or that put users at risk.
        </li>
        <li>We may block domains used for scams or abuse. We tell the listing owner by email when we hide or remove a listing.</li>
      </ul>

      <h2 id="emails">9. Emails</h2>
      <p>
        We send emails you need for the Service: receipts, login links, and outbid alerts for listings you paid for. You can change or switch off outbid alerts at any time
        (every alert has a one-click unsubscribe link, and your dashboard has alert settings). We don&apos;t send marketing emails without your consent.
      </p>

      <h2 id="public">10. What is public</h2>
      <p>
        Listing names, links, logos, descriptions, amounts paid, ranks, rank history, click counts and the public payment ledger are public. Payer email addresses are never
        shown publicly. See the <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2 id="acceptable-use">11. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>use stolen payment methods, file false chargebacks, or try to manipulate ranks, clicks or alerts (for example with bots or fake clicks);</li>
        <li>scrape the Service in a way that harms it, or attack, overload or probe its security;</li>
        <li>impersonate others or list things you have no right to promote;</li>
        <li>use the Service for anything illegal.</li>
      </ul>

      <h2 id="ip">12. Our intellectual property</h2>
      <p>
        The TopSpot name, logo, design and software belong to {l.company}. You may share links, screenshots and the rank badge we provide; you may not copy the Service or
        present it as your own.
      </p>

      <h2 id="liability">13. Disclaimers and limitation of liability</h2>
      <ul>
        <li>The Service is provided &ldquo;as is&rdquo;. We work to keep it available and accurate but don&apos;t guarantee uninterrupted or error-free operation.</li>
        <li>
          To the extent the law allows, we are not liable for indirect or consequential losses (such as lost profits), and our total liability to you is limited to the amount
          you paid to TopSpot in the 12 months before the claim.
        </li>
        <li>Nothing in these terms limits liability that cannot be limited by law, or your statutory rights as a consumer.</li>
      </ul>

      <h2 id="indemnity">14. Indemnity</h2>
      <p>
        If someone makes a claim against us because of your listing content or your breach of these terms, you agree to cover our reasonable costs of dealing with it.
      </p>

      <h2 id="termination">15. Suspension and ending</h2>
      <p>
        You can stop using TopSpot and delete your account at any time from your dashboard. We may suspend or end access for anyone who seriously or repeatedly breaks these
        terms. Payments already made follow the Refund Policy.
      </p>

      <h2 id="changes">16. Changes</h2>
      <p>
        We may update these terms. We&apos;ll change the &ldquo;last updated&rdquo; date and, for important changes, notify listing owners by email. Continuing to use the
        Service after a change means you accept the new terms; changes never apply to payments made before them.
      </p>

      <h2 id="law">17. Governing law and disputes</h2>
      <p>
        These terms are governed by the laws of India. Courts in {l.jurisdiction} have jurisdiction, without taking away any right you have to bring a claim where you live
        under consumer law. Please contact us first — most problems are solved quickly by email.
      </p>

      <h2 id="contact">18. Contact and grievances</h2>
      <p>
        Questions: <a href={`mailto:${l.email}`}>{l.email}</a>. Grievance Officer: {l.grievanceOfficer}, {l.address}, <a href={`mailto:${l.email}`}>{l.email}</a>. See{" "}
        <Link href="/contact">Contact</Link>.
      </p>
    </LegalShell>
  );
}

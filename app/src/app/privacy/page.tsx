import Link from "next/link";
import { legalInfo } from "@/server/config/legal";
import { pageMeta } from "@/server/seo/seo";
import { LegalShell } from "@/components/legal/legal-shell";

export const metadata = pageMeta({
  title: "Privacy Policy",
  description: "What TopSpot collects, why, who processes it, how long we keep it, cookies, and your rights under India's DPDP Act and the GDPR.",
  path: "/privacy",
});

export default function PrivacyPage() {
  const l = legalInfo();
  return (
    <LegalShell
      active="/privacy"
      title="Privacy Policy"
      intro={
        <p>
          We collect as little as we can: your email, what you list and pay, and privacy-friendly click statistics. We never sell data, never show your email publicly, and
          don&apos;t use advertising or tracking cookies.
        </p>
      }
    >
      <h2 id="controller">1. Who is responsible</h2>
      <p>
        {l.company}, {l.address}, is responsible for your personal data on TopSpot (the &ldquo;data fiduciary&rdquo; under India&apos;s Digital Personal Data Protection
        Act, 2023, and the &ldquo;controller&rdquo; under the EU/UK GDPR). Contact: <a href={`mailto:${l.email}`}>{l.email}</a>.
      </p>

      <h2 id="collect">2. What we collect</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Examples</th>
            <th>Where it comes from</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Contact</td>
            <td>Your email address</td>
            <td>You, at checkout or login</td>
          </tr>
          <tr>
            <td>Listing</td>
            <td>Link, name, logo, description, category, city</td>
            <td>You, and the public page you link to</td>
          </tr>
          <tr>
            <td>Payments</td>
            <td>Amount, currency, date, status, payment and refund references</td>
            <td>Dodo Payments. We never receive card numbers or UPI details.</td>
          </tr>
          <tr>
            <td>Clicks</td>
            <td>Time, board, referring website (host only), country, a one-way hash of IP address + browser</td>
            <td>Your browser when you click &ldquo;Visit&rdquo;. The raw IP address is not stored.</td>
          </tr>
          <tr>
            <td>Security</td>
            <td>Hashed IP for rate limits and abuse reports, login session, admin 2FA status</td>
            <td>Your browser</td>
          </tr>
          <tr>
            <td>Emails</td>
            <td>Copies of the emails we send you (receipts, alerts, login links)</td>
            <td>Us</td>
          </tr>
        </tbody>
      </table>

      <h2 id="why">3. Why we use it (and the legal basis)</h2>
      <ul>
        <li>
          <strong>To provide TopSpot</strong> — create and rank listings, take payments, show your dashboard, send receipts and login links (performing our contract with you).
        </li>
        <li>
          <strong>Outbid alerts</strong> — emails when someone passes you on a board you paid for (part of the service you asked for; switch off any time in your dashboard or
          with the unsubscribe link).
        </li>
        <li>
          <strong>Keep records</strong> — payment and tax records we must keep by law (legal obligation).
        </li>
        <li>
          <strong>Safety and moderation</strong> — prevent fraud, spam and abuse, review reported listings (our legitimate interest in a safe service).
        </li>
        <li>
          <strong>Statistics</strong> — click counts and cost per click for owners, public click totals, and counters on the boards (legitimate interest; based on hashed data).
        </li>
        <li>
          <strong>Optional cookies</strong> — only with your consent (see Cookies).
        </li>
      </ul>

      <h2 id="public">4. What is public</h2>
      <p>
        Listing details, amounts paid, ranks, rank history, click totals, and the <Link href="/ledger">public ledger</Link> (date, board, listing, amount and an anonymous
        reference per payment). <strong>Your email address is never public.</strong>
      </p>

      <h2 id="sharing">5. Who processes data for us</h2>
      <p>We don&apos;t sell personal data. We share it only with providers that run parts of TopSpot for us, under contracts that protect it:</p>
      <table>
        <thead>
          <tr>
            <th>Provider</th>
            <th>For</th>
            <th>Data</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Dodo Payments</td>
            <td>Payments (merchant of record), refunds</td>
            <td>Email, amount, payment details you enter on their checkout</td>
          </tr>
          <tr>
            <td>Neon</td>
            <td>Database (Singapore)</td>
            <td>Everything listed above</td>
          </tr>
          <tr>
            <td>Vercel</td>
            <td>Hosting the website</td>
            <td>Requests to the site (incl. IP address in their logs)</td>
          </tr>
          <tr>
            <td>Resend</td>
            <td>Sending email</td>
            <td>Your email address and the email content</td>
          </tr>
          <tr>
            <td>Google Safe Browsing</td>
            <td>Checking listed links for malware/phishing</td>
            <td>The listed link only</td>
          </tr>
        </tbody>
      </table>
      <p>We may also disclose data when the law requires it, or to protect users from fraud.</p>

      <h2 id="transfers">6. Where data is stored</h2>
      <p>
        Our database and servers run in Singapore; some providers also process data in other countries (such as the USA). Where required, we rely on appropriate safeguards
        such as standard contractual clauses.
      </p>

      <h2 id="retention">7. How long we keep it</h2>
      <ul>
        <li>Account and alert settings: until you delete your account.</li>
        <li>Payment records: as long as tax and accounting law requires (in India, generally 8 years), even after account deletion.</li>
        <li>Listings: while they are on TopSpot; ask us to remove one at any time (see Refund Policy for money).</li>
        <li>Click records: kept to show owners their statistics; they contain no raw IP address.</li>
        <li>Login links expire after 15 minutes; login sessions after 30 days.</li>
      </ul>

      <h2 id="rights">8. Your rights</h2>
      <p>
        Under the DPDP Act you can ask for a summary of your data and how it&apos;s used, correction, completion or erasure, grievance redressal, and to nominate someone to
        exercise your rights. Under the GDPR you also have the rights to portability, restriction and objection, and to complain to your data protection authority.
      </p>
      <ul>
        <li>
          <strong>Download or delete</strong> your data yourself: log in → <Link href="/dashboard">My listings</Link> → &ldquo;Your data&rdquo;.
        </li>
        <li>
          Anything else: email <a href={`mailto:${l.email}`}>{l.email}</a>. We reply within 30 days (usually much sooner).
        </li>
        <li>Withdrawing consent (for example to optional cookies) doesn&apos;t affect what was done before.</li>
      </ul>

      <h2 id="cookies">9. Cookies and browser storage</h2>
      <p>We use no analytics, advertising or tracking cookies.</p>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Type</th>
            <th>Purpose</th>
            <th>Lasts</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>ts_session</td>
            <td>Essential</td>
            <td>Keeps you logged in (only after you log in)</td>
            <td>30 days</td>
          </tr>
          <tr>
            <td>ts_consent</td>
            <td>Essential</td>
            <td>Remembers your cookie choice</td>
            <td>1 year</td>
          </tr>
          <tr>
            <td>ts_region</td>
            <td>Preference (needs consent)</td>
            <td>Remembers whether you use the India or Global board</td>
            <td>1 year</td>
          </tr>
          <tr>
            <td>theme (browser storage)</td>
            <td>Preference</td>
            <td>Remembers light/dark mode — only if you switch it yourself</td>
            <td>Until cleared</td>
          </tr>
        </tbody>
      </table>
      <p>
        Change your choice any time with the &ldquo;Cookie settings&rdquo; link at the bottom of every page. If you choose &ldquo;Reject all&rdquo;, TopSpot still works; it
        just picks your board from your location each time.
      </p>

      <h2 id="security">10. Security</h2>
      <p>
        Connections are encrypted (HTTPS). IP addresses are stored only as salted one-way hashes, login and session tokens only as hashes, and admin access requires
        two-factor authentication. No system is perfectly secure; if a breach affects you, we will tell you and the authorities as the law requires.
      </p>

      <h2 id="children">11. Children</h2>
      <p>TopSpot is not for anyone under 18, and we don&apos;t knowingly collect their data. If you think a child has given us data, contact us and we&apos;ll delete it.</p>

      <h2 id="changes">12. Changes</h2>
      <p>We&apos;ll update the date above when this policy changes, and email listing owners about important changes.</p>

      <h2 id="grievance">13. Grievance Officer</h2>
      <p>
        {l.grievanceOfficer}
        <br />
        {l.company}, {l.address}
        <br />
        <a href={`mailto:${l.email}`}>{l.email}</a>
        <br />
        We acknowledge complaints within 48 hours and aim to resolve them within 30 days.
      </p>
    </LegalShell>
  );
}

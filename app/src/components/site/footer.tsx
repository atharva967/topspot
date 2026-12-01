import Link from "next/link";
import { LEGAL_PAGES } from "@/lib/legal-pages";
import { RegionFlag } from "@/components/ui/region-flag";
import { CookieSettingsLink } from "./cookie-notice";
import { TopSpotMark } from "./header";

const link = "hover:text-fg";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 text-sm text-muted md:grid-cols-[1.2fr_2fr]">
        <div className="flex items-start gap-2">
          <TopSpotMark className="size-6 shrink-0" />
          <span>
            <b className="text-fg">TopSpot</b> · rank is what you pay. Paid placement, not an endorsement.
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <nav aria-label="Boards" className="flex flex-col gap-2">
            <Link href="/in" className={link}>
              <RegionFlag region="in" /> India board
            </Link>
            <Link href="/global" className={link}>
              <RegionFlag region="global" /> Global board
            </Link>
            <Link href="/ledger" className={link}>
              Public ledger
            </Link>
            <Link href="/dashboard" className={link}>
              My listings
            </Link>
          </nav>
          <nav aria-label="Help" className="flex flex-col gap-2">
            {LEGAL_PAGES.filter((p) => ["/rules", "/faq", "/about", "/contact"].includes(p.href)).map((p) => (
              <Link key={p.href} href={p.href} className={link}>
                {p.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Legal" className="flex flex-col gap-2">
            {LEGAL_PAGES.filter((p) => ["/terms", "/privacy", "/refunds"].includes(p.href)).map((p) => (
              <Link key={p.href} href={p.href} className={link}>
                {p.label}
              </Link>
            ))}
            <CookieSettingsLink className={`text-left ${link}`} />
          </nav>
        </div>
      </div>
    </footer>
  );
}

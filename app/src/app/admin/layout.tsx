import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · TopSpot" }, robots: { index: false, follow: false } };

const NAV = [
  ["/admin", "Overview"],
  ["/admin/moderation", "Moderation"],
  ["/admin/payments", "Payments"],
  ["/admin/listings", "Listings"],
  ["/admin/settings", "Settings"],
  ["/admin/audit", "Audit log"],
] as const;

/** Admin console chrome. Every page checks admin + 2FA itself (inside Suspense), and so does every action. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div data-region="global" className="flex min-h-full flex-1 flex-col">
      <SiteHeader region="global" />
      <div className="border-b border-line bg-sunken/60">
        <nav className="mx-auto flex w-full max-w-6xl items-center gap-1 overflow-x-auto px-4 py-2 text-sm" aria-label="Admin">
          <span className="mr-2 inline-flex items-center gap-1 font-semibold text-accent">
            <ShieldCheck className="size-4" /> Admin
          </span>
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-1.5 whitespace-nowrap text-muted hover:bg-elev hover:text-fg">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <SiteFooter />
    </div>
  );
}

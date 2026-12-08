import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { Suspense } from "react";
import { Providers } from "@/components/providers";
import { NavProgress } from "@/components/site/nav-progress";
import { CookieNotice } from "@/components/site/cookie-notice";
import { siteUrl } from "@/server/seo/seo";
import { isStaging } from "@/server/staging";
import "./globals.css";

// Self-hosted variable fonts (npm @fontsource-variable/*): no network needed at build time,
// no requests to Google from visitors.
const display = localFont({
  src: "../../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
});
const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});
const mono = localFont({
  src: "../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jetbrains",
  weight: "100 800",
  display: "swap",
});

const DESCRIPTION = "Public leaderboard where rank is what you pay. Global board in USD, India board in INR with UPI. Outbid alerts, real click stats.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "TopSpot — rank is what you pay", template: "%s · TopSpot" },
  description: DESCRIPTION,
  applicationName: "TopSpot",
  openGraph: { siteName: "TopSpot", type: "website", title: "TopSpot — rank is what you pay", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "TopSpot — rank is what you pay", description: DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0b10" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${inter.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {isStaging() && (
          <div role="note" className="bg-amber-400 px-4 py-1.5 text-center text-sm font-semibold text-black">
            STAGING — test copy of TopSpot. Payments are simulated, emails go to <Link href="/dev/mail" className="underline">/dev/mail</Link>. Nothing here is live.
          </div>
        )}
        <Providers>
          <Suspense fallback={null}>
            <NavProgress />
          </Suspense>
          {children}
          <CookieNotice />
        </Providers>
      </body>
    </html>
  );
}

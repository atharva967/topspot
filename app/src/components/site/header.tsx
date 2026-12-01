"use client";

import Link from "next/link";
import { UserRound } from "lucide-react";
import { usePathname } from "next/navigation";
import type { RegionCode } from "@/server/config/regions";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Suspense } from "react";
import { RegionSwitch, RegionSwitchStatic } from "./region-switch";

export function TopSpotMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="tsg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#tsg)" />
      <rect x="6" y="17" width="5" height="9" rx="1.5" fill="white" opacity=".7" />
      <rect x="13.5" y="10" width="5" height="16" rx="1.5" fill="white" />
      <rect x="21" y="20" width="5" height="6" rx="1.5" fill="white" opacity=".5" />
      <path d="M13.2 6.2l1.4 1.6 1.4-2.4 1.4 2.4 1.4-1.6-.5 3H13.7z" fill="white" />
    </svg>
  );
}

/** Region comes from the prop, or from the URL (/in…, /global…) — so layouts never block on params. */
export function SiteHeader({ region }: { region?: RegionCode }) {
  // Only read the URL when no region is given: usePathname() outside <Suspense> blocks prerendering.
  // Pages with a forced region aren't boards: "Claim a spot" takes you to that board's claim box.
  return region ? <HeaderBar region={region} claimHref={`/${region}#claim`} /> : <PathAwareHeader />;
}

function PathAwareHeader() {
  const pathname = usePathname();
  return <HeaderBar region={pathname.startsWith("/in") ? "in" : "global"} claimHref="#claim" />;
}

function HeaderBar({ region, claimHref }: { region: RegionCode; claimHref: string }) {
  return (
    <header data-region={region} className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-4">
        <Link href={`/${region}`} className="flex shrink-0 items-center gap-2 sm:gap-2.5" aria-label="TopSpot home">
          <TopSpotMark className="size-7 sm:size-8" />
          <span className="font-display text-lg font-extrabold tracking-tight sm:text-xl">
            Top<span className="text-gradient">Spot</span>
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Suspense fallback={<RegionSwitchStatic region={region} />}>
            <RegionSwitch region={region} />
          </Suspense>
          <Link href="/dashboard" className="hidden rounded-full px-3 py-2 text-sm font-semibold text-muted transition hover:text-fg md:inline-flex">
            My listings
          </Link>
          <Link
            href="/dashboard"
            aria-label="My listings"
            title="My listings"
            className="inline-flex size-9 items-center justify-center rounded-full border border-line text-muted transition hover:text-fg md:hidden"
          >
            <UserRound className="size-4" />
          </Link>
          <Link
            href={claimHref}
            className="hidden rounded-full bg-fg px-4 py-2 text-sm font-semibold text-bg transition hover:opacity-90 sm:inline-flex"
          >
            Claim a spot
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

/** Static header used while the URL-aware header streams in (no hooks → prerenderable). */
export function SiteHeaderShell() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4">
        <span className="flex items-center gap-2.5">
          <TopSpotMark />
          <span className="font-display text-xl font-extrabold tracking-tight">
            Top<span className="text-gradient">Spot</span>
          </span>
        </span>
      </div>
    </header>
  );
}

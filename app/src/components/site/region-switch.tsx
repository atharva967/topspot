"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import type { RegionCode } from "@/server/config/regions";
import { boardPath, parseBoardPath } from "@/lib/paths";
import { cn } from "@/lib/cn";
import { RegionFlag } from "@/components/ui/region-flag";

const OPTIONS: { code: RegionCode; label: string }[] = [
  { code: "in", label: "India ₹" },
  { code: "global", label: "Global $" },
];

/** Switches region while keeping the same view (today/category) where it exists. */
export function RegionSwitch({ region }: { region: RegionCode }) {
  const pathname = usePathname();
  const parsed = parseBoardPath(pathname);

  const hrefFor = (target: RegionCode) => {
    if (!parsed) return `/${target}`;
    const scope = parsed.scope.type === "city" && target !== "in" ? { type: "region" as const } : parsed.scope;
    return boardPath(target, scope, parsed.window);
  };

  return <RegionSwitchView region={region} hrefFor={hrefFor} />;
}

/** Same pills linking to each board's home: shown while the URL-aware switch streams in. */
export function RegionSwitchStatic({ region }: { region: RegionCode }) {
  return <RegionSwitchView region={region} hrefFor={(t) => `/${t}`} />;
}

function RegionSwitchView({ region, hrefFor }: { region: RegionCode; hrefFor: (target: RegionCode) => string }) {
  return (
    <div className="relative flex rounded-full border border-line bg-sunken p-1 text-sm">
      {OPTIONS.map((o) => {
        const active = o.code === region;
        return (
          <Link
            key={o.code}
            href={hrefFor(o.code)}
            data-region={o.code}
            aria-current={active ? "page" : undefined}
            className={cn("relative z-10 rounded-full px-3 py-1.5 font-medium transition-colors", active ? "text-accent-fg" : "text-muted hover:text-fg")}
          >
            {active && (
              <motion.span
                layoutId="region-pill"
                className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-accent to-accent-2 shadow-sm"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="mr-1.5"><RegionFlag region={o.code} /></span>
            <span className="hidden sm:inline">{o.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

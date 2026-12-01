import type { RegionCode } from "@/server/config/regions";
import { SiteFooter } from "./footer";
import { SiteHeader } from "./header";

/** Header + backdrop + footer for pages outside the /in and /global layouts. */
export function PageShell({ region = "in", width = "max-w-6xl", children }: { region?: RegionCode; width?: string; children: React.ReactNode }) {
  return (
    <div data-region={region} className="flex min-h-full flex-1 flex-col">
      <SiteHeader region={region} />
      <main className="relative flex-1">
        <div className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" aria-hidden />
        <div className={`mx-auto w-full ${width} px-4 py-10`}>{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

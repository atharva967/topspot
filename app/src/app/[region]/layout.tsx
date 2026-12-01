import { Suspense } from "react";
import { SiteHeader, SiteHeaderShell } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";

/** Shared chrome for /in/* and /global/*. Params are validated by each page inside Suspense. */
export default function RegionLayout({ children }: LayoutProps<"/[region]">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <Suspense fallback={<SiteHeaderShell />}>
        <SiteHeader />
      </Suspense>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

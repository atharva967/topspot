import Link from "next/link";
import { FileWarning } from "lucide-react";
import { env } from "@/server/env";
import { LEGAL_PAGES, LEGAL_UPDATED, legalInfo } from "@/server/config/legal";
import { PageShell } from "@/components/site/page-shell";
import { cn } from "@/lib/cn";

/** Shared frame for Rules / FAQ / Terms / Privacy / Refunds / About / Contact. */
export function LegalShell({
  active,
  title,
  intro,
  children,
  updated = true,
}: {
  active: (typeof LEGAL_PAGES)[number]["href"];
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  updated?: boolean;
}) {
  const info = legalInfo();
  const showDraft = info.missing.length > 0 && env().devTools;
  return (
    <PageShell width="max-w-3xl">
      <nav aria-label="Legal and help pages" className="-mx-1 flex gap-1 overflow-x-auto pb-1 text-sm">
        {LEGAL_PAGES.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            aria-current={p.href === active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full px-3 py-1.5 font-medium whitespace-nowrap transition",
              p.href === active ? "bg-fg text-bg" : "text-muted hover:bg-elev hover:text-fg",
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      {showDraft && (
        <p className="mt-5 flex items-start gap-2 rounded-2xl border border-dashed border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <FileWarning className="mt-0.5 size-4 shrink-0" />
          <span>
            Dev notice: fill in {info.missing.join(", ")} (see docs/07-go-live-setup.md). Text in [brackets] is a placeholder. Have a lawyer review these pages before
            launch.
          </span>
        </p>
      )}

      <header className="mt-6">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        {updated && <p className="mt-1 text-sm text-faint">Last updated {LEGAL_UPDATED}</p>}
        {intro && <div className="mt-4 text-lg text-muted">{intro}</div>}
      </header>

      <article className="prose-legal mt-8">{children}</article>
    </PageShell>
  );
}

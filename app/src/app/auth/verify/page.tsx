import type { Metadata } from "next";
import { Suspense } from "react";
import { LogIn } from "lucide-react";
import { verifyLoginAction } from "@/app/actions/auth";
import { PageShell } from "@/components/site/page-shell";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

/**
 * The magic link lands here. Logging in needs one tap (a POST), so email security scanners that
 * "open" links can't use up the one-time token before the real person does.
 */
export default function VerifyPage(props: PageProps<"/auth/verify">) {
  return (
    <PageShell width="max-w-md">
      <Suspense fallback={null}>
        <Verify searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Verify({ searchParams }: { searchParams: PageProps<"/auth/verify">["searchParams"] }) {
  const t = String((await searchParams).t ?? "");
  return (
    <div className="mt-16 text-center">
      <LogIn className="mx-auto size-10 text-accent" />
      <h1 className="mt-4 font-display text-3xl font-extrabold">Log in to TopSpot</h1>
      <p className="mt-2 text-muted">Tap the button to open your dashboard on this device.</p>
      <form action={verifyLoginAction} className="mt-6">
        <input type="hidden" name="t" value={t} />
        <button className="rounded-xl bg-gradient-to-r from-accent to-accent-2 px-8 py-3 font-semibold text-accent-fg">Continue to my dashboard</button>
      </form>
    </div>
  );
}

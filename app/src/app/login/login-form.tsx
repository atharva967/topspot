"use client";

import Link from "next/link";
import { Loader2, MailCheck } from "lucide-react";
import { useActionState } from "react";
import { requestLoginAction, type LoginState } from "@/app/actions/auth";

export function LoginForm({ next, devMailbox }: { next: string; devMailbox: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLoginAction, null);

  if (state?.ok) {
    return (
      <div className="mt-6 rounded-3xl border border-line bg-elev p-6 text-center">
        <MailCheck className="mx-auto size-10 text-up" />
        <h2 className="mt-3 font-display text-xl font-bold">Check your email</h2>
        <p className="mt-1 text-sm text-muted">
          If <b className="text-fg">{state.email}</b> is linked to a listing, a login link is on its way. It works once, for 15 minutes.
        </p>
        {devMailbox && (
          <Link href="/dev/mail" className="mt-4 inline-flex rounded-xl border border-dashed border-amber-500 px-4 py-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
            Dev: open the mailbox
          </Link>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="mt-6 grid gap-3">
      <input type="hidden" name="next" value={next} />
      <input
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@company.com"
        aria-label="Email"
        className="h-12 rounded-xl border border-line bg-elev px-4 outline-none focus:border-accent focus:ring-4 focus:ring-[var(--accent-glow)]"
      />
      {state && !state.ok && <p className="text-sm text-down">{state.message}</p>}
      <button disabled={pending} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-fg font-semibold text-bg disabled:opacity-60">
        {pending && <Loader2 className="size-4 animate-spin" />}
        Email me a login link
      </button>
    </form>
  );
}

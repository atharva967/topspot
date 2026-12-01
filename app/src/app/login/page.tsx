import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/session";
import { safeNextPath } from "@/server/auth/magic-link";
import { isAdmin } from "@/server/admin/access";
import { adminEmails } from "@/server/admin/guard";
import { env } from "@/server/env";
import { PageShell } from "@/components/site/page-shell";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

const ERRORS: Record<string, string> = {
  expired: "That login link has expired. Get a new one below.",
  used: "That login link was already used. Get a new one below.",
  invalid: "That login link isn't valid. Get a new one below.",
};

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <PageShell width="max-w-md">
      <Suspense fallback={<p className="mt-16 text-center text-muted">Loading…</p>}>
        <Login searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : "/dashboard");
  const forAdmin = next.startsWith("/admin");
  const user = await currentUser();
  // Already signed in → straight on. Exception: a non-admin heading to /admin sees the form to switch accounts.
  if (user && (!forAdmin || isAdmin(user, adminEmails()))) redirect(next);
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : null;
  return (
    <div className="mt-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{forAdmin ? "Admin login" : "Your listings"}</h1>
      <p className="mt-2 text-muted">
        {forAdmin
          ? "Log in with an admin email. You'll also need the code from your authenticator app."
          : "Log in with the email you used at checkout to see clicks, cost per click and rank history, edit your listing and manage outbid alerts. No password needed."}
      </p>
      {user && forAdmin && <p className="mt-4 rounded-xl bg-sunken px-3 py-2 text-sm">You&apos;re signed in as {user.email}, which isn&apos;t an admin account.</p>}
      {sp.signedOut === "1" && <p className="mt-4 rounded-xl bg-sunken px-3 py-2 text-sm">You&apos;re logged out.</p>}
      {sp.deleted === "1" && (
        <p className="mt-4 rounded-xl bg-sunken px-3 py-2 text-sm">Your account was deleted and you&apos;re logged out. Payment records are kept as the law requires.</p>
      )}
      {error && <p className="mt-4 rounded-xl bg-down/10 px-3 py-2 text-sm text-down">{error}</p>}
      <LoginForm next={next} devMailbox={env().devTools && !env().RESEND_API_KEY} />
    </div>
  );
}

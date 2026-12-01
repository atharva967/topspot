"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { consumeMagicLink, requestMagicLink } from "@/server/auth/magic-link";
import { requestMeta, setSessionCookie, signOut } from "@/server/auth/session";
import { emailTransport } from "@/server/deps";
import { env } from "@/server/env";

export type LoginState = { ok: true; email: string } | { ok: false; message: string } | null;

export async function requestLoginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const meta = await requestMeta();
  const res = await requestMagicLink(
    { db: getDb(), email: emailTransport(), appUrl: env().APP_URL },
    { email, next: String(form.get("next") ?? ""), ipHash: meta.ipHash },
  );
  if (!res.ok) return { ok: false, message: res.message };
  return { ok: true, email: email.trim().toLowerCase() };
}

/** POST from the /auth/verify page (a button, so email link-scanners can't burn the one-time link). */
export async function verifyLoginAction(form: FormData): Promise<void> {
  const token = String(form.get("t") ?? "");
  const res = await consumeMagicLink(getDb(), token, await requestMeta());
  if (!res.ok) redirect(`/login?error=${res.reason}`);
  await setSessionCookie(res.sessionToken, res.expiresAt);
  redirect(res.next);
}

export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/login?signedOut=1");
}

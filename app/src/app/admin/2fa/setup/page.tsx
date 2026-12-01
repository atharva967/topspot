import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { getDb } from "@/db/client";
import { beginTotpSetup, isAdmin } from "@/server/admin/access";
import { adminEmails } from "@/server/admin/guard";
import { currentUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { TotpForm } from "@/components/admin/forms";

export const metadata = { title: "Set up 2FA" };

export default function TotpSetupPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-md animate-pulse rounded-3xl bg-sunken" />}>
      <Setup />
    </Suspense>
  );
}

async function Setup() {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/login?next=%2Fadmin");
  if (!isAdmin(user, adminEmails())) notFound();
  if (user.totpEnabled) redirect("/admin");
  const setup = await beginTotpSetup(getDb(), user, env().TOTP_ENCRYPTION_KEY);
  if ("error" in setup) redirect("/admin");
  // Rendered on our server from our own data — no third-party QR service sees the secret.
  const svg = await QRCode.toString(setup.uri, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#16140f", light: "#ffffff" } });

  return (
    <div className="mx-auto max-w-md">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Turn on two-factor login</h1>
      <p className="mt-2 text-muted">
        The admin console can refund money and remove listings, so it needs a code from an authenticator app (Google Authenticator, 1Password, Authy…) as well as your
        email link.
      </p>
      <ol className="mt-6 space-y-4 text-sm">
        <li>
          <b>1.</b> Scan this code with the app:
          <div className="mt-3 w-52 rounded-2xl bg-white p-3" dangerouslySetInnerHTML={{ __html: svg }} />
        </li>
        <li>
          <b>2.</b> Or type this key into the app:
          <code className="mt-2 block rounded-lg border border-line bg-sunken px-3 py-2 font-mono text-sm tracking-wider break-all select-all">
            {setup.secret.match(/.{1,4}/g)!.join(" ")}
          </code>
        </li>
        <li>
          <b>3.</b> Enter the 6-digit code it shows:
          <TotpForm setup />
        </li>
      </ol>
    </div>
  );
}

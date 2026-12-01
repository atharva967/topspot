import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { isAdmin } from "@/server/admin/access";
import { adminEmails } from "@/server/admin/guard";
import { safeNextPath } from "@/server/auth/magic-link";
import { currentUser } from "@/server/auth/session";
import { TotpForm } from "@/components/admin/forms";

export const metadata = { title: "Two-factor check" };

export default function TotpPage(props: PageProps<"/admin/2fa">) {
  return (
    <Suspense fallback={<div className="mx-auto h-64 max-w-sm animate-pulse rounded-3xl bg-sunken" />}>
      <Check searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Check({ searchParams }: { searchParams: PageProps<"/admin/2fa">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  const user = await currentUser();
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : "/admin");
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!isAdmin(user, adminEmails())) notFound();
  if (!user.totpEnabled) redirect("/admin/2fa/setup");
  return (
    <div className="mx-auto max-w-sm text-center">
      <KeyRound className="mx-auto size-10 text-accent" />
      <h1 className="mt-3 font-display text-2xl font-extrabold">Enter your 2FA code</h1>
      <p className="mt-1 text-sm text-muted">Signed in as {user.email}. Admin access asks again every 12 hours.</p>
      <TotpForm setup={false} next={next} />
    </div>
  );
}

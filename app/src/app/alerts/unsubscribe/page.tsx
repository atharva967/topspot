import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BellOff } from "lucide-react";
import { getDb } from "@/db/client";
import { describeUnsubscribe } from "@/server/alerts/unsubscribe";
import { env } from "@/server/env";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { unsubscribeAction } from "./actions";

export const metadata: Metadata = { title: "Outbid alerts", robots: { index: false } };

export default function UnsubscribePage(props: PageProps<"/alerts/unsubscribe">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteHeader region="global" />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-16 text-center">
        <Suspense fallback={<p>Loading…</p>}>
          <Body searchParams={props.searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/alerts/unsubscribe">["searchParams"] }) {
  const sp = await searchParams;
  const t = String(sp.t ?? "");
  await connection();
  const info = await describeUnsubscribe(getDb(), t, env().RETAKE_LINK_SECRET);
  if (!info) {
    return (
      <>
        <h1 className="font-display text-3xl font-extrabold">This link isn&apos;t valid</h1>
        <p className="mt-2 text-muted">Use the link from your most recent alert email.</p>
      </>
    );
  }
  if (info.alreadyMuted || sp.done === "1") {
    return (
      <>
        <BellOff className="mx-auto size-10 text-muted" />
        <h1 className="mt-4 font-display text-3xl font-extrabold">Alerts are off</h1>
        <p className="mt-2 text-muted">
          {info.email} won&apos;t get outbid alerts for <b className="text-fg">{info.listingTitle}</b> anymore.
        </p>
        <Link href="/in" className="mt-6 inline-flex rounded-xl border border-line px-5 py-2.5 font-semibold">
          Back to the boards
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">Stop outbid alerts?</h1>
      <p className="mt-2 text-muted">
        {info.email} will no longer be told when someone passes <b className="text-fg">{info.listingTitle}</b>. You&apos;ll still get payment receipts.
      </p>
      <form action={unsubscribeAction} className="mt-6">
        <input type="hidden" name="t" value={t} />
        <button className="rounded-xl bg-fg px-6 py-3 font-semibold text-bg">Turn off alerts</button>
      </form>
    </>
  );
}

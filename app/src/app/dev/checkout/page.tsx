import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { listings, payments } from "@/db/schema";
import { REGIONS, type RegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { formatMinor } from "@/server/money";
import { simulateCheckout } from "@/app/actions/dev-checkout";

/** DEV ONLY stand-in for Dodo's hosted checkout. */
export default function DevCheckoutPage(props: PageProps<"/dev/checkout">) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <Suspense fallback={<p>Loading checkout…</p>}>
        <Checkout searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Checkout({ searchParams }: { searchParams: PageProps<"/dev/checkout">["searchParams"] }) {
  await connection();
  if (env().paymentsProvider !== "fake" || !env().devTools) notFound();
  const pid = String((await searchParams).pid ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(pid)) notFound();
  const [row] = await getDb()
    .select({ p: payments, title: listings.title })
    .from(payments)
    .innerJoin(listings, eq(listings.id, payments.listingId))
    .where(eq(payments.id, pid));
  if (!row) notFound();
  const region = REGIONS[row.p.region as RegionCode];
  const isIndia = region.code === "in";

  return (
    <div className="rounded-2xl border border-dashed border-amber-500 p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-amber-600">Simulated checkout · dev only</p>
      <h1 className="mt-2 text-2xl font-bold">{formatMinor(row.p.amountMinor, region)}</h1>
      <p className="mt-1 text-sm text-zinc-500">
        {row.title} · {region.name} board · {row.p.kind} · status: <b>{row.p.status}</b>
      </p>
      <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        In production this page is Dodo Payments ({isIndia ? "UPI, RuPay, Indian cards" : "cards, Apple/Google Pay"}). Here, the button
        sends a signed webhook to our own server — the same path a real payment takes.
      </p>
      <form action={simulateCheckout} className="mt-6 grid gap-3">
        <input type="hidden" name="pid" value={pid} />
        <button name="outcome" value="pay" className="rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700">
          {isIndia ? "Pay with UPI (simulate success)" : "Pay with card (simulate success)"}
        </button>
        <button name="outcome" value="fail" className="rounded-xl border border-zinc-300 px-4 py-3 font-semibold dark:border-zinc-700">
          Simulate failed payment
        </button>
      </form>
    </div>
  );
}

import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { categories } from "@/db/schema";
import { CITY_NAMES, INDIA_CITIES } from "@/server/config/regions";
import { env } from "@/server/env";
import { ClaimForm } from "./claim-form";

/** DEV ONLY: bare claim form to exercise step 2 end to end. The real claim UI is step 3. */
export default function DevClaimPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-12">
      <p className="text-xs font-semibold uppercase tracking-widest text-amber-600">Dev tool · step 2 payments</p>
      <h1 className="mt-2 text-2xl font-bold">Claim a spot</h1>
      <Suspense fallback={<p className="mt-6">Loading…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}

async function Form() {
  await connection();
  if (!env().devTools) notFound();
  const cats = await getDb().select({ slug: categories.slug, name: categories.name }).from(categories).orderBy(asc(categories.sort));
  return <ClaimForm categories={cats} cities={INDIA_CITIES.map((c) => ({ slug: c, name: CITY_NAMES[c] }))} />;
}

"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { payments } from "@/db/schema";
import { env } from "@/server/env";
import { getProvider } from "@/server/payments";
import { FakeProvider } from "@/server/payments/fake";

/**
 * DEV ONLY: "pay" on the simulated checkout. Sends a signed Dodo-shaped webhook to our own
 * /api/webhooks/fake over HTTP, exactly like Dodo would, then returns to /success.
 */
export async function simulateCheckout(form: FormData): Promise<void> {
  const e = env();
  if (e.paymentsProvider !== "fake" || !e.devTools) throw new Error("dev checkout disabled");
  const provider = getProvider("fake") as FakeProvider;
  const pid = String(form.get("pid") ?? "");
  const outcome = form.get("outcome") === "fail" ? "fail" : "pay";

  const [p] = await getDb().select().from(payments).where(eq(payments.id, pid));
  if (!p) throw new Error("unknown payment");

  const { body, headers } =
    outcome === "pay"
      ? provider.signEvent("payment.succeeded", {
          payment_id: `fake_pay_${p.id.slice(0, 8)}_${Date.now().toString(36)}`,
          checkout_session_id: p.providerCheckoutId,
          total_amount: p.amountMinor,
          currency: p.currency,
          metadata: { paymentId: p.id, region: p.region },
          status: "succeeded",
        })
      : provider.signEvent("payment.failed", {
          payment_id: `fake_pay_${p.id.slice(0, 8)}_failed`,
          checkout_session_id: p.providerCheckoutId,
          total_amount: p.amountMinor,
          currency: p.currency,
          metadata: { paymentId: p.id, region: p.region },
          status: "failed",
        });

  const res = await fetch(`${e.APP_URL}/api/webhooks/fake`, { method: "POST", body, headers });
  if (!res.ok) throw new Error(`webhook returned ${res.status}`);
  redirect(`/success?pid=${p.id}`);
}

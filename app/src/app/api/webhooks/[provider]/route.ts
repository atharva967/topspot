import { NextResponse } from "next/server";
import { applyProviderEvent } from "@/server/payments/apply-payment";
import { getProvider, isProviderName } from "@/server/payments";
import { WebhookVerificationError } from "@/server/payments/provider";
import { applyDeps } from "@/server/deps";
import { env } from "@/server/env";
import { alertAdmins } from "@/server/ops/alert";

/**
 * POST /api/webhooks/dodo  (and /api/webhooks/fake in development)
 * Verifies the Standard Webhooks signature against the RAW body, then applies the event.
 *  400 → bad signature (provider will not retry usefully)
 *  500 → processing error (provider retries; processing is idempotent)
 */
export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/[provider]">) {
  const { provider: name } = await ctx.params;
  // Only the active provider's endpoint accepts events (dodo before keys are set, or fake in production → 404).
  if (!isProviderName(name) || name !== env().paymentsProvider) {
    return NextResponse.json({ error: "unknown provider" }, { status: 404 });
  }
  const provider = getProvider(name);
  const raw = await req.text();

  let event;
  try {
    event = provider.parseWebhook(raw, req.headers);
  } catch (err) {
    if (err instanceof WebhookVerificationError) {
      console.warn(`[webhook:${name}] rejected: ${err.message}`);
      return NextResponse.json({ error: "invalid signature" }, { status: 400 });
    }
    throw err;
  }

  try {
    const result = await applyProviderEvent(applyDeps(), name, event);
    console.info(`[webhook:${name}] ${event.rawType} ${event.eventId} → ${result.status}${"reason" in result ? ` (${result.reason})` : ""}`);
    return NextResponse.json({ received: true, result: result.status });
  } catch (err) {
    // A failed payment webhook means someone paid and their rank may not update: tell the admins.
    await alertAdmins("Payment webhook failed", err, { provider: name, event: event.rawType, eventId: event.eventId });
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}

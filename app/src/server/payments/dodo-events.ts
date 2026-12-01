/**
 * Verifies and maps Dodo Payments webhooks (Standard Webhooks spec).
 * Shared by the real Dodo adapter and the dev "fake" provider, which sends Dodo-shaped payloads.
 */
import { Webhook, WebhookVerificationError as SwError } from "standardwebhooks";
import { type ProviderEvent, WebhookVerificationError } from "./provider";

interface DodoEnvelope {
  type: string;
  data: Record<string, unknown>;
}

function header(headers: Headers, name: string): string {
  const v = headers.get(name);
  if (!v) throw new WebhookVerificationError(`missing ${name} header`);
  return v;
}

export function verifyStandardWebhook(secret: string, rawBody: string, headers: Headers): { eventId: string; body: DodoEnvelope } {
  const eventId = header(headers, "webhook-id");
  try {
    const body = new Webhook(secret).verify(rawBody, {
      "webhook-id": eventId,
      "webhook-timestamp": header(headers, "webhook-timestamp"),
      "webhook-signature": header(headers, "webhook-signature"),
    }) as DodoEnvelope;
    if (!body || typeof body.type !== "string" || typeof body.data !== "object" || body.data === null) {
      throw new WebhookVerificationError("unexpected webhook payload shape");
    }
    return { eventId, body };
  } catch (err) {
    if (err instanceof WebhookVerificationError) throw err;
    if (err instanceof SwError) throw new WebhookVerificationError(err.message);
    throw new WebhookVerificationError("invalid webhook");
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

export function mapDodoEvent(eventId: string, body: DodoEnvelope): ProviderEvent {
  const d = body.data;
  const meta = (d.metadata && typeof d.metadata === "object" ? d.metadata : {}) as Record<string, unknown>;
  const base = { eventId, rawType: body.type, payload: body };

  switch (body.type) {
    case "payment.succeeded": {
      const providerPaymentId = str(d.payment_id);
      if (!providerPaymentId) throw new WebhookVerificationError("payment.succeeded without payment_id");
      return {
        ...base,
        type: "payment.succeeded",
        providerPaymentId,
        checkoutId: str(d.checkout_session_id),
        paymentId: str(meta.paymentId),
        totalAmountMinor: typeof d.total_amount === "number" ? d.total_amount : 0,
        currency: str(d.currency) ?? "",
      };
    }
    case "payment.failed":
    case "payment.cancelled":
      return {
        ...base,
        type: "payment.failed",
        providerPaymentId: str(d.payment_id),
        checkoutId: str(d.checkout_session_id),
        paymentId: str(meta.paymentId),
      };
    case "refund.succeeded": {
      const providerPaymentId = str(d.payment_id);
      if (!providerPaymentId) throw new WebhookVerificationError("refund without payment_id");
      return { ...base, type: "refund.succeeded", providerPaymentId, refundId: str(d.refund_id) ?? eventId };
    }
    case "dispute.opened":
    case "dispute.won":
    case "dispute.lost":
    case "dispute.accepted": {
      const providerPaymentId = str(d.payment_id);
      if (!providerPaymentId) throw new WebhookVerificationError("dispute without payment_id");
      const type = body.type === "dispute.accepted" ? "dispute.lost" : body.type;
      return { ...base, type, providerPaymentId, disputeId: str(d.dispute_id) ?? eventId };
    }
    default:
      return { ...base, type: "ignored" };
  }
}

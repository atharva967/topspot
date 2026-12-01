/**
 * DEV-ONLY payment provider. Simulates Dodo: checkout opens our own /dev/checkout page, and
 * "paying" there sends a Dodo-shaped, Standard-Webhooks-SIGNED event to /api/webhooks/fake —
 * so the exact same verify → apply path runs as in production. Disabled in production by env.ts.
 */
import { randomUUID } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { mapDodoEvent, verifyStandardWebhook } from "./dodo-events";
import type { CheckoutSession, CreateCheckoutInput, PaymentProvider } from "./provider";

export class FakeProvider implements PaymentProvider {
  readonly name = "fake" as const;

  constructor(
    private webhookKey: string,
    private appUrl: string,
  ) {}

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    return { checkoutId: `fake_cs_${input.paymentId}`, url: `${this.appUrl}/dev/checkout?pid=${input.paymentId}` };
  }

  parseWebhook(rawBody: string, headers: Headers) {
    const { eventId, body } = verifyStandardWebhook(this.webhookKey, rawBody, headers);
    return mapDodoEvent(eventId, body);
  }

  async refund(providerPaymentId: string): Promise<void> {
    // Simulate the provider confirming the refund asynchronously via webhook.
    const { body, headers } = this.signEvent("refund.succeeded", { payment_id: providerPaymentId, refund_id: `fake_rf_${randomUUID()}` });
    void fetch(`${this.appUrl}/api/webhooks/fake`, { method: "POST", body, headers }).catch(() => {});
  }

  isAllowedCheckoutUrl(url: string): boolean {
    return url.startsWith(`${this.appUrl}/dev/checkout?`);
  }

  /** Builds a signed Dodo-shaped webhook (used by the dev checkout page and by tests). */
  signEvent(type: string, data: Record<string, unknown>, eventId = `evt_${randomUUID()}`): { body: string; headers: Headers } {
    const body = JSON.stringify({ business_id: "fake_business", type, timestamp: new Date().toISOString(), data });
    const now = new Date();
    const signature = new Webhook(this.webhookKey).sign(eventId, now, body);
    const headers = new Headers({
      "content-type": "application/json",
      "webhook-id": eventId,
      "webhook-timestamp": String(Math.floor(now.getTime() / 1000)),
      "webhook-signature": signature,
    });
    return { body, headers };
  }
}

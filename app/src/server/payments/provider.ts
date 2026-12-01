/**
 * Payment provider abstraction. Source: techspec.md §7.1.
 * The webhook is the ONLY thing that makes a payment real.
 */
import type { CurrencyCode, RegionCode } from "../config/regions";

export type ProviderName = "dodo" | "fake";

export interface CreateCheckoutInput {
  paymentId: string;
  region: RegionCode;
  amountMinor: number;
  currency: CurrencyCode;
  email: string;
  productName: string;
  returnUrl: string;
}

export interface CheckoutSession {
  checkoutId: string;
  url: string;
}

interface EventBase {
  /** Unique id of this webhook delivery (Standard Webhooks `webhook-id`) — idempotency key. */
  eventId: string;
  rawType: string;
  payload: unknown;
}

export type ProviderEvent = EventBase &
  (
    | {
        type: "payment.succeeded";
        providerPaymentId: string;
        checkoutId: string | null;
        /** Our payments.id from checkout metadata, when the provider echoes it. */
        paymentId: string | null;
        totalAmountMinor: number;
        currency: string;
      }
    | { type: "payment.failed"; providerPaymentId: string | null; checkoutId: string | null; paymentId: string | null }
    | { type: "refund.succeeded"; providerPaymentId: string; refundId: string }
    | { type: "dispute.opened" | "dispute.won" | "dispute.lost"; providerPaymentId: string; disputeId: string }
    | { type: "ignored" }
  );

export class WebhookVerificationError extends Error {}

export interface PaymentProvider {
  readonly name: ProviderName;
  createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession>;
  /** Verifies the signature against the RAW body and maps the event. Throws WebhookVerificationError. */
  parseWebhook(rawBody: string, headers: Headers): ProviderEvent;
  refund(providerPaymentId: string, reason: string): Promise<void>;
  /** Only redirect browsers to URLs this returns true for. */
  isAllowedCheckoutUrl(url: string): boolean;
}

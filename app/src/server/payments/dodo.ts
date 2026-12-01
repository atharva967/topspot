import DodoPayments from "dodopayments";
import { mapDodoEvent, verifyStandardWebhook } from "./dodo-events";
import type { CheckoutSession, CreateCheckoutInput, PaymentProvider } from "./provider";

export interface DodoConfig {
  apiKey: string;
  webhookKey: string;
  environment: "test_mode" | "live_mode";
  productIdByCurrency: { USD: string; INR: string };
}

/** Dodo Payments adapter (Merchant of Record: cards worldwide, UPI/RuPay in INR). techspec.md §7.2 */
export class DodoProvider implements PaymentProvider {
  readonly name = "dodo" as const;
  private client: DodoPayments;

  constructor(private config: DodoConfig) {
    this.client = new DodoPayments({ bearerToken: config.apiKey, environment: config.environment });
  }

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSession> {
    const session = await this.client.checkoutSessions.create({
      // Pay-what-you-want product: `amount` sets the exact price in minor units.
      product_cart: [{ product_id: this.config.productIdByCurrency[input.currency], quantity: 1, amount: input.amountMinor }],
      customer: { email: input.email },
      return_url: input.returnUrl,
      metadata: { paymentId: input.paymentId, region: input.region },
    });
    if (!session.checkout_url) throw new Error("Dodo did not return a checkout URL");
    return { checkoutId: session.session_id, url: session.checkout_url };
  }

  parseWebhook(rawBody: string, headers: Headers) {
    const { eventId, body } = verifyStandardWebhook(this.config.webhookKey, rawBody, headers);
    return mapDodoEvent(eventId, body);
  }

  async refund(providerPaymentId: string, reason: string): Promise<void> {
    await this.client.refunds.create({ payment_id: providerPaymentId, reason });
  }

  isAllowedCheckoutUrl(url: string): boolean {
    try {
      const u = new URL(url);
      return u.protocol === "https:" && (u.hostname === "dodopayments.com" || u.hostname.endsWith(".dodopayments.com"));
    } catch {
      return false;
    }
  }
}

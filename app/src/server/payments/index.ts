import "server-only";
import { env } from "../env";
import { DodoProvider } from "./dodo";
import { FakeProvider } from "./fake";
import type { PaymentProvider, ProviderName } from "./provider";

const instances = new Map<ProviderName, PaymentProvider>();

export function getProvider(name: ProviderName = env().paymentsProvider): PaymentProvider {
  const existing = instances.get(name);
  if (existing) return existing;
  const e = env();
  let p: PaymentProvider;
  if (name === "dodo") {
    p = new DodoProvider({
      apiKey: e.DODO_PAYMENTS_API_KEY!,
      webhookKey: e.DODO_PAYMENTS_WEBHOOK_KEY!,
      environment: e.DODO_PAYMENTS_ENV,
      productIdByCurrency: { USD: e.DODO_PRODUCT_USD!, INR: e.DODO_PRODUCT_INR! },
    });
  } else {
    if (e.paymentsProvider !== "fake") throw new Error("fake payment provider is disabled");
    p = new FakeProvider(e.FAKE_WEBHOOK_KEY, e.APP_URL);
  }
  instances.set(name, p);
  return p;
}

export function isProviderName(v: string): v is ProviderName {
  return v === "dodo" || v === "fake";
}

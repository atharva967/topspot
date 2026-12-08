import "server-only";
import { z } from "zod";
import { isLocalPreview } from "./local-preview";
import { isStaging, resolveDatabaseUrl, stagingAppUrl } from "./staging";

/**
 * Server environment, validated once. Dev-friendly defaults; production refuses to start
 * with missing secrets or the fake payment provider.
 */
const DEV_FAKE_WEBHOOK_KEY = `whsec_${Buffer.from("topspot-dev-fake-webhook-secret-0001").toString("base64")}`;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  PAYMENTS_PROVIDER: z.enum(["dodo", "fake"]).optional(),
  DODO_PAYMENTS_API_KEY: z.string().min(1).optional(),
  DODO_PAYMENTS_WEBHOOK_KEY: z.string().min(1).optional(),
  DODO_PAYMENTS_ENV: z.enum(["test_mode", "live_mode"]).default("test_mode"),
  DODO_PRODUCT_USD: z.string().min(1).optional(),
  DODO_PRODUCT_INR: z.string().min(1).optional(),
  FAKE_WEBHOOK_KEY: z.string().default(DEV_FAKE_WEBHOOK_KEY),
  IP_HASH_SALT: z.string().default("dev-ip-salt"),
  LEDGER_REF_SECRET: z.string().default("dev-ledger-secret"),
  CRON_SECRET: z.string().optional(),
  GOOGLE_WEB_RISK_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().default("TopSpot <alerts@topspot.example>"),
  RETAKE_LINK_SECRET: z.string().default("dev-retake-secret"),
  /** Encrypts admin 2FA secrets at rest. */
  TOTP_ENCRYPTION_KEY: z.string().default("dev-totp-key"),
  /** Comma-separated emails that are admins (in addition to users.role = admin). */
  ADMIN_EMAILS: z.string().default(""),
  /** "1" = local production preview (see isLocalPreview). */
  TOPSPOT_LOCAL_PREVIEW: z.string().optional(),
  /** Legal pages (step 8): who runs TopSpot. Required in production. */
  LEGAL_COMPANY_NAME: z.string().optional(),
  LEGAL_ADDRESS: z.string().optional(),
  CONTACT_EMAIL: z.email().optional(),
  GRIEVANCE_OFFICER_NAME: z.string().optional(),
  /** Courts for disputes, e.g. "Bengaluru, Karnataka, India". */
  LEGAL_JURISDICTION: z.string().optional(),
});

export type Env = z.infer<typeof schema> & {
  paymentsProvider: "dodo" | "fake";
  /** Dev pages (simulated checkout, dev mailbox, "simulate a bid") are available. */
  devTools: boolean;
  localPreview: boolean;
  /** Vercel preview running as the staging test site (see ./staging.ts). */
  staging: boolean;
};

function load(): Env {
  const raw = Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v]));
  const staging = isStaging();
  if (staging) {
    // Test copy: its own address, simulator payments, emails kept in the dev mailbox — even if live keys are present.
    raw.APP_URL = stagingAppUrl() ?? raw.APP_URL;
    raw.RESEND_API_KEY = undefined;
    raw.PAYMENTS_PROVIDER ??= "fake";
    resolveDatabaseUrl(); // throws if the staging database is missing or is the live one
  }
  const env = schema.parse(raw);
  const paymentsProvider = env.PAYMENTS_PROVIDER ?? (env.DODO_PAYMENTS_API_KEY ? "dodo" : "fake");
  const localPreview = isLocalPreview(env.TOPSPOT_LOCAL_PREVIEW, env.APP_URL, process.env.DATABASE_URL);
  const devTools = env.NODE_ENV !== "production" || localPreview || staging;

  if (env.NODE_ENV === "production" && !localPreview && !staging && process.env.NEXT_PHASE !== "phase-production-build") {
    const missing: string[] = [];
    if (paymentsProvider !== "dodo") missing.push("PAYMENTS_PROVIDER=dodo (fake provider is dev-only)");
    for (const k of ["DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_KEY", "DODO_PRODUCT_USD", "DODO_PRODUCT_INR", "CRON_SECRET"] as const) {
      if (!env[k]) missing.push(k);
    }
    if (env.IP_HASH_SALT.startsWith("dev-")) missing.push("IP_HASH_SALT");
    if (env.LEDGER_REF_SECRET.startsWith("dev-")) missing.push("LEDGER_REF_SECRET");
    if (env.RETAKE_LINK_SECRET.startsWith("dev-")) missing.push("RETAKE_LINK_SECRET");
    if (env.TOTP_ENCRYPTION_KEY.startsWith("dev-")) missing.push("TOTP_ENCRYPTION_KEY");
    if (!env.RESEND_API_KEY) missing.push("RESEND_API_KEY");
    // The embedded local database can't run on Vercel (read-only disk): production needs Neon.
    if (!/^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "")) missing.push("DATABASE_URL (Neon postgres://…)");
    // Terms/Privacy must name the business and a grievance officer (India DPDP Act / IT Rules).
    for (const k of ["LEGAL_COMPANY_NAME", "LEGAL_ADDRESS", "CONTACT_EMAIL", "GRIEVANCE_OFFICER_NAME"] as const) {
      if (!env[k]) missing.push(k);
    }
    if (missing.length) throw new Error(`Missing production configuration: ${missing.join(", ")}`);
  }
  // Not during `next build`: the webhook secret only exists after the first deploy (it needs the site's URL).
  if (paymentsProvider === "dodo" && process.env.NEXT_PHASE !== "phase-production-build") {
    for (const k of ["DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_KEY", "DODO_PRODUCT_USD", "DODO_PRODUCT_INR"] as const) {
      if (!env[k]) throw new Error(`PAYMENTS_PROVIDER=dodo needs ${k}`);
    }
  }
  return { ...env, paymentsProvider, devTools, localPreview, staging };
}


let cached: Env | undefined;
export function env(): Env {
  return (cached ??= load());
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = undefined;
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { isStaging, resolveDatabaseUrl, sameDatabase, StagingConfigError, stagingAppUrl } from "@/server/staging";
import { sameDatabase as buildSameDatabase } from "../../scripts/vercel-build.mjs";

vi.mock("server-only", () => ({}));

const LIVE = "postgresql://u:p@ep-live-123-pooler.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const LIVE_DIRECT = "postgresql://u:p@ep-live-123.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const STAGING = "postgresql://u:p@ep-staging-456-pooler.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

describe("staging switch", () => {
  it("is on only for a Vercel preview with TOPSPOT_STAGING=1 — never in production", () => {
    expect(isStaging({ VERCEL_ENV: "preview", TOPSPOT_STAGING: "1" })).toBe(true);
    expect(isStaging({ VERCEL_ENV: "production", TOPSPOT_STAGING: "1" })).toBe(false);
    expect(isStaging({ TOPSPOT_STAGING: "1" })).toBe(false);
    expect(isStaging({ VERCEL_ENV: "preview" })).toBe(false);
  });

  it("uses the staging database and never falls back to the live one", () => {
    const base = { VERCEL_ENV: "preview", TOPSPOT_STAGING: "1", DATABASE_URL: LIVE };
    expect(resolveDatabaseUrl({ ...base, STAGING_DATABASE_URL: STAGING })).toBe(STAGING);
    expect(() => resolveDatabaseUrl(base)).toThrow(StagingConfigError);
    expect(() => resolveDatabaseUrl({ ...base, STAGING_DATABASE_URL: LIVE_DIRECT })).toThrow(/live database/);
    expect(() => resolveDatabaseUrl({ ...base, STAGING_DATABASE_URL: "pglite:memory" })).toThrow(StagingConfigError);
  });

  it("leaves production and local alone", () => {
    expect(resolveDatabaseUrl({ VERCEL_ENV: "production", TOPSPOT_STAGING: "1", DATABASE_URL: LIVE })).toBe(LIVE);
    expect(resolveDatabaseUrl({})).toBeUndefined();
  });

  it("treats pooled and direct Neon hosts as the same database (app and build script agree)", () => {
    for (const same of [sameDatabase, buildSameDatabase]) {
      expect(same(LIVE, LIVE_DIRECT)).toBe(true);
      expect(same(LIVE, STAGING)).toBe(false);
      expect(same(STAGING, undefined)).toBe(false);
    }
  });

  it("links point at the preview's own address", () => {
    expect(stagingAppUrl({ VERCEL_BRANCH_URL: "topspot-git-staging.vercel.app", VERCEL_URL: "topspot-abc.vercel.app" })).toBe("https://topspot-git-staging.vercel.app");
    expect(stagingAppUrl({ VERCEL_URL: "topspot-abc.vercel.app" })).toBe("https://topspot-abc.vercel.app");
    expect(stagingAppUrl({})).toBeUndefined();
  });
});

describe("env() on staging", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    (await import("@/server/env")).resetEnvCache();
  });

  const stub = (vars: Record<string, string>) => {
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  };

  it("uses the simulator, keeps emails in the dev mailbox and its own address, even with live keys present", async () => {
    stub({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      TOPSPOT_STAGING: "1",
      DATABASE_URL: LIVE,
      STAGING_DATABASE_URL: STAGING,
      VERCEL_BRANCH_URL: "topspot-git-staging.vercel.app",
      APP_URL: "https://topspot-344e.vercel.app",
      RESEND_API_KEY: "re_live_key",
      DODO_PAYMENTS_API_KEY: "dodo_key",
    });
    const { env, resetEnvCache } = await import("@/server/env");
    resetEnvCache();
    const e = env();
    expect(e.staging).toBe(true);
    expect(e.paymentsProvider).toBe("fake");
    expect(e.devTools).toBe(true);
    expect(e.RESEND_API_KEY).toBeUndefined();
    expect(e.APP_URL).toBe("https://topspot-git-staging.vercel.app");
  });

  it("refuses to start staging without its own database", async () => {
    stub({ NODE_ENV: "production", VERCEL_ENV: "preview", TOPSPOT_STAGING: "1", DATABASE_URL: LIVE });
    const { env, resetEnvCache } = await import("@/server/env");
    resetEnvCache();
    expect(() => env()).toThrow(StagingConfigError);
  });

  it("TOPSPOT_STAGING is ignored in production (live checks still apply)", async () => {
    stub({ NODE_ENV: "production", VERCEL_ENV: "production", TOPSPOT_STAGING: "1", DATABASE_URL: LIVE });
    const { env, resetEnvCache } = await import("@/server/env");
    resetEnvCache();
    expect(() => env()).toThrow(/Missing production configuration/);
  });
});

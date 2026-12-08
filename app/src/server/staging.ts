/**
 * Staging: a safe test copy of the site on Vercel *preview* deployments.
 *
 * Turned on only when BOTH are true: Vercel says this is a preview (VERCEL_ENV=preview) and TOPSPOT_STAGING=1.
 * It can never switch on in production. In staging:
 *  - the database is STAGING_DATABASE_URL (a separate Neon branch). It never falls back to DATABASE_URL,
 *    which is the live database — no staging URL means the site refuses to start;
 *  - payments use the simulator and emails stay in the dev mailbox (/dev/mail), even if live keys are present;
 *  - links point at the preview's own address.
 * No imports: used by the database client, env, proxy and build scripts.
 */
type Vars = Record<string, string | undefined>;

export function isStaging(e: Vars = process.env): boolean {
  return e.TOPSPOT_STAGING === "1" && e.VERCEL_ENV === "preview";
}

export class StagingConfigError extends Error {}

/** The database this process should use. */
export function resolveDatabaseUrl(e: Vars = process.env): string | undefined {
  if (!isStaging(e)) return e.DATABASE_URL;
  const url = e.STAGING_DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    throw new StagingConfigError("Staging needs STAGING_DATABASE_URL (a separate Neon branch) — refusing to use the live database");
  }
  if (sameDatabase(url, e.DATABASE_URL)) {
    throw new StagingConfigError("STAGING_DATABASE_URL points at the live database — use a separate Neon branch");
  }
  return url;
}

/** Same host + database name (pooled and direct Neon hosts count as the same). */
export function sameDatabase(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  try {
    const norm = (u: string) => {
      const x = new URL(u);
      return `${x.hostname.replace(/-pooler(?=\.)/, "")}${x.pathname}`;
    };
    return norm(a) === norm(b);
  } catch {
    return a === b;
  }
}

/** The preview's own https address (stable per branch when available). */
export function stagingAppUrl(e: Vars = process.env): string | undefined {
  const host = e.VERCEL_BRANCH_URL || e.VERCEL_URL;
  return host ? `https://${host}` : undefined;
}

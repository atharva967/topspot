// Vercel runs this instead of `npm run build` (package.json "vercel-build").
//
//   1. Tests must pass, or the deploy stops and the live site keeps the previous version.
//      They run with a clean environment: in-memory database, no live keys (no real emails or payments).
//   2. Production build (`next build`, which also type-checks).
//   3. Production deploys: apply database updates (migrations) to the live database,
//      over Neon's direct (non-pooled) connection. Only after a good build, so a broken build never touches the database.
//      Migrations must only ADD things (tables/columns), so the old version keeps working until the new one is live.
//
//      Staging previews (TOPSPOT_STAGING=1): the same, but only to STAGING_DATABASE_URL — never the live one.
//
// Emergency only: set SKIP_DEPLOY_TESTS=1 in Vercel to skip step 1 for one deploy.
import { spawnSync } from "node:child_process";

const isProduction = process.env.VERCEL_ENV === "production";

function run(label, cmd, args, env) {
  console.log(`\n▶ ${label}`);
  const started = Date.now();
  const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error(`\n✖ ${label} failed — deploy stopped. The live site keeps the previous version.`);
    process.exit(r.status ?? 1);
  }
  console.log(`✔ ${label} (${Math.round((Date.now() - started) / 1000)}s)`);
}

/** Only what Node/npm need — none of Vercel's secrets reach the tests. */
function cleanTestEnv() {
  const keep = ["PATH", "HOME", "TMPDIR", "TEMP", "TMP", "SystemRoot", "USERPROFILE", "APPDATA", "LANG"];
  const env = Object.fromEntries(keep.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
  return { ...env, CI: "1", DATABASE_URL: "pglite:memory" };
}

/**
 * Neon's pooled host is "ep-…-pooler.<region>…"; migrations go over the direct host.
 * @param {Record<string, string | undefined>} env
 */
export function directDatabaseUrl(env = process.env) {
  if (env.DATABASE_URL_UNPOOLED) return env.DATABASE_URL_UNPOOLED;
  const raw = env.DATABASE_URL ?? "";
  try {
    const url = new URL(raw);
    url.hostname = url.hostname.replace(/-pooler(?=\.)/, "");
    return url.toString();
  } catch {
    return raw;
  }
}

/**
 * Same Neon database? Pooled and direct hosts count as the same.
 * @param {string} a
 * @param {string | undefined} b
 */
export function sameDatabase(a, b) {
  if (!a || !b) return false;
  try {
    const norm = (/** @type {string} */ u) => {
      const x = new URL(u);
      return x.hostname.replace(/-pooler(?=\.)/, "") + x.pathname;
    };
    return norm(a) === norm(b);
  } catch {
    return a === b;
  }
}

if (process.argv[1]?.endsWith("vercel-build.mjs")) {
  if (process.env.SKIP_DEPLOY_TESTS === "1") console.warn("⚠ SKIP_DEPLOY_TESTS=1 — tests skipped for this deploy");
  else run("Tests", "npx", ["vitest", "run"], cleanTestEnv());

  run("Build", "npx", ["next", "build"], process.env);

  if (isProduction) {
    if (!/^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "")) {
      console.error("✖ Production deploy without a postgres DATABASE_URL — deploy stopped.");
      process.exit(1);
    }
    run("Database updates (live)", "npx", ["tsx", "src/db/migrate.ts"], { ...process.env, DATABASE_URL: directDatabaseUrl() });
  } else if (process.env.VERCEL_ENV === "preview" && process.env.TOPSPOT_STAGING === "1") {
    // Staging (src/server/staging.ts): bring the staging database up to date — never the live one.
    const staging = process.env.STAGING_DATABASE_URL ?? "";
    if (!/^postgres(ql)?:\/\//.test(staging) || sameDatabase(staging, process.env.DATABASE_URL)) {
      console.error("✖ Staging needs STAGING_DATABASE_URL set to a separate Neon branch — deploy stopped.");
      process.exit(1);
    }
    const direct = directDatabaseUrl({ DATABASE_URL: staging, DATABASE_URL_UNPOOLED: process.env.STAGING_DATABASE_URL_UNPOOLED });
    run("Database updates (staging)", "npx", ["tsx", "src/db/migrate.ts"], { ...process.env, TOPSPOT_STAGING: "", DATABASE_URL: direct });
  } else {
    console.log(`\n• ${process.env.VERCEL_ENV ?? "local"} build: database updates skipped (production and staging only)`);
  }
}

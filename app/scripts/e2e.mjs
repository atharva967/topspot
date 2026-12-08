// `npm run e2e` — end-to-end test of claim → pay → rank → alert in a real browser.
//   1. fresh embedded database in ../.data/e2e (reference data only, no listings)
//   2. production build (skip with `--no-build` to reuse the last one)
//   3. Playwright starts the site on port 3100 and runs e2e/*.spec.ts
// Payment simulator + dev mailbox only: no live keys reach the site, nothing leaves this machine.
// First time on a new machine: `npm run e2e:install` (browser goes into node_modules, not your user folder).
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const skipBuild = args.includes("--no-build");
const passThrough = args.filter((a) => a !== "--no-build");
const port = process.env.E2E_PORT || "3100";
const dbDir = path.resolve(process.cwd(), "..", ".data", "e2e");

const env = { ...process.env };
for (const k of Object.keys(env)) {
  if (/^(DODO_|RESEND_|GOOGLE_WEB_RISK|CRON_SECRET|DATABASE_URL)/.test(k)) delete env[k];
}
Object.assign(env, {
  PLAYWRIGHT_BROWSERS_PATH: "0", // browsers live in node_modules (keep downloads inside the project)
  NODE_ENV: "production",
  TOPSPOT_LOCAL_PREVIEW: "1",
  APP_URL: `http://localhost:${port}`,
  DATABASE_URL: `pglite:${dbDir}`,
  E2E_PORT: port,
  NEXT_TELEMETRY_DISABLED: "1",
});

function run(label, cmd, cmdArgs, extraEnv = {}) {
  console.log(`\n▶ ${label}`);
  const r = spawnSync(cmd, cmdArgs, { stdio: "inherit", env: { ...env, ...extraEnv }, shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error(`✖ ${label} failed`);
    process.exit(r.status ?? 1);
  }
}

if (args.includes("--install")) {
  run("Install Chromium for tests", "npx", ["playwright", "install", ...(process.env.CI ? ["--with-deps"] : []), "chromium"]);
  process.exit(0);
}

rmSync(dbDir, { recursive: true, force: true });
run("Fresh test database", "npx", ["tsx", "src/db/migrate.ts"], { NODE_ENV: "development" });
run("Reference data", "npx", ["tsx", "src/db/seed.ts"], { NODE_ENV: "development" });
if (!skipBuild) run("Production build", "npx", ["next", "build"]);
run("Browser tests", "npx", ["playwright", "test", ...passThrough]);

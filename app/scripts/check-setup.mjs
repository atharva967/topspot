// `npm run setup:check` — checks the production setup BEFORE you rely on it:
//   database reachable + migrated + seeded · Dodo key/mode/products · webhook secret · Resend domain · secrets · Web Risk key.
// Reads `.env.vercel` — your private production settings worksheet (git-ignored, not loaded by Next.js). You can also pull it
// from Vercel with `npx vercel env pull .env.vercel --environment=production`. Other file: `npm run setup:check -- --env path/to/file`.
// Never prints secret values. Read-only: it changes nothing in any account or database.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const envFile = args.includes("--env") ? args[args.indexOf("--env") + 1] : ".env.vercel";

function parseEnvFile(file) {
  const out = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

if (!existsSync(envFile)) {
  console.error(`\n✖ ${envFile} not found.\n  Copy .env.example to ${envFile} and fill it in (it is git-ignored), or pull it from Vercel:\n  npx vercel env pull ${envFile} --environment=production\n`);
  process.exit(1);
}
const env = { ...parseEnvFile(envFile), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("TOPSPOT_CHECK_"))) };

let failures = 0;
let warnings = 0;
const ok = (m) => console.log(`  ✔ ${m}`);
const bad = (m) => (failures++, console.log(`  ✖ ${m}`));
const warn = (m) => (warnings++, console.log(`  ⚠ ${m}`));
const section = (t) => console.log(`\n${t}`);
function check(cond, good, problem, level = bad) {
  if (cond) ok(good);
  else level(problem);
}

// --- 1. Site address + secrets ------------------------------------------------------
section("1 · Site address and secrets");
try {
  const u = new URL(env.APP_URL ?? "");
  if (u.protocol !== "https:") bad(`APP_URL must start with https:// (now ${u.origin})`);
  else if (/localhost|127\.0\.0\.1/.test(u.hostname)) bad("APP_URL points to localhost — use your real domain or the *.vercel.app address");
  else ok(`APP_URL = ${u.origin}`);
} catch {
  bad("APP_URL is missing or not a URL (e.g. https://topspot.in)");
}
for (const k of ["IP_HASH_SALT", "LEDGER_REF_SECRET", "RETAKE_LINK_SECRET", "TOTP_ENCRYPTION_KEY", "CRON_SECRET"]) {
  const v = env[k] ?? "";
  if (!v) bad(`${k} is missing (run: npm run secrets)`);
  else if (v.startsWith("dev-")) bad(`${k} still has the development value`);
  else if (v.length < 32) warn(`${k} is short (${v.length} chars) — use npm run secrets for a strong one`);
  else ok(`${k} set`);
}
for (const k of ["LEGAL_COMPANY_NAME", "LEGAL_ADDRESS", "CONTACT_EMAIL", "GRIEVANCE_OFFICER_NAME"]) {
  check(!!env[k], `${k} set (shown on Terms / Privacy / Contact)`, `${k} is missing — the legal pages need it and production won't start without it`);
}
const admins = (env.ADMIN_EMAILS ?? "").split(/[,;\s]+/).filter((e) => e.includes("@"));
check(admins.length, `ADMIN_EMAILS: ${admins.length} admin${admins.length === 1 ? "" : "s"}`, "ADMIN_EMAILS is empty — nobody can open /admin unless granted with npm run admin:grant", warn);

// --- 2. Database (Neon) ------------------------------------------------------------------
section("2 · Database (Neon Postgres)");
const dbUrl = env.DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\//.test(dbUrl)) {
  bad("DATABASE_URL must be the Neon connection string (postgresql://…)");
} else {
  const { default: postgres } = await import("postgres");
  const sql = postgres(dbUrl, { ssl: "require", max: 1, connect_timeout: 10, idle_timeout: 2 });
  try {
    const host = new URL(dbUrl).hostname;
    await sql`select 1`;
    ok(`connected to ${host}${host.includes("-pooler") ? " (pooled — good for Vercel)" : ""}`);
    if (!host.includes("-pooler")) warn("use the POOLED connection string (host contains '-pooler') for the app on Vercel");
    if (!host.includes("ap-southeast-1")) warn("database is not in Singapore (aws-ap-southeast-1) — pages will be slower from India");
    const local = readdirSync(path.join("src", "db", "migrations")).filter((f) => f.endsWith(".sql")).length;
    let applied = 0;
    try {
      [{ n: applied }] = await sql`select count(*)::int as n from drizzle.__drizzle_migrations`;
    } catch {
      applied = 0;
    }
    check(applied >= local, `migrations applied (${applied}/${local})`, `migrations: ${applied}/${local} applied — run the migrate command from the guide`);
    if (applied > 0) {
      const [{ n: tenants }] = await sql`select count(*)::int as n from tenants`;
      const [{ n: cats }] = await sql`select count(*)::int as n from categories`;
      check(tenants > 0 && cats > 0, `seeded (${cats} categories)`, "not seeded — run npm run db:seed with this DATABASE_URL");
      const [{ n: adminUsers }] = await sql`select count(*)::int as n from users where role = 'admin'`;
      check(adminUsers + admins.length > 0, `${adminUsers} admin user(s) in the database`, "no admin users yet — run npm run admin:grant -- you@company.com with this DATABASE_URL", warn);
    }
  } catch (err) {
    bad(`could not connect: ${String(err.message ?? err).slice(0, 160)}`);
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

// --- 3. Dodo Payments ----------------------------------------------------------------------
section("3 · Dodo Payments");
const mode = env.DODO_PAYMENTS_ENV || "test_mode";
const key = env.DODO_PAYMENTS_API_KEY ?? "";
if (env.PAYMENTS_PROVIDER && env.PAYMENTS_PROVIDER !== "dodo") bad(`PAYMENTS_PROVIDER is "${env.PAYMENTS_PROVIDER}" — set it to dodo (or remove it)`);
if (!["test_mode", "live_mode"].includes(mode)) bad(`DODO_PAYMENTS_ENV must be test_mode or live_mode (now "${mode}")`);
else ok(`mode: ${mode === "live_mode" ? "LIVE (real money)" : "test (no real money)"}`);
if (!key) bad("DODO_PAYMENTS_API_KEY is missing (Dodo dashboard → Developer → API Keys)");
else if (mode === "test_mode" && !key.startsWith("dodo_test_")) bad("API key is not a test key (should start dodo_test_) but DODO_PAYMENTS_ENV=test_mode");
else if (mode === "live_mode" && !key.startsWith("dodo_live_")) bad("API key is not a live key (should start dodo_live_) but DODO_PAYMENTS_ENV=live_mode");
else ok("API key matches the mode");
const wh = env.DODO_PAYMENTS_WEBHOOK_KEY ?? "";
check(wh.startsWith("whsec_"), "webhook secret looks right (whsec_…)", "DODO_PAYMENTS_WEBHOOK_KEY missing or wrong (copy the signing secret of your webhook, starts with whsec_)");

if (key) {
  const { default: DodoPayments } = await import("dodopayments");
  const client = new DodoPayments({ bearerToken: key, environment: mode });
  const expect = { DODO_PRODUCT_USD: { currency: "USD", min: 5 }, DODO_PRODUCT_INR: { currency: "INR", min: 199 } };
  for (const [k, want] of Object.entries(expect)) {
    const id = env[k];
    if (!id) {
      bad(`${k} is missing (product id, starts with pdt_)`);
      continue;
    }
    try {
      const p = await client.products.retrieve(id);
      const price = p.price ?? {};
      const currency = String(price.currency ?? "").toUpperCase();
      const pwyw = price.pay_what_you_want === true;
      const problems = [];
      if (currency !== want.currency) problems.push(`currency is ${currency || "?"}, should be ${want.currency}`);
      if (!pwyw) problems.push("'Pay What You Want' is OFF — turn it on in the product's pricing");
      if (p.is_recurring) problems.push("it's a subscription — it must be a one-time product");
      check(!problems.length, `${k}: "${p.name ?? id}" · ${currency} · pay-what-you-want`, `${k} (${p.name ?? id}): ${problems.join("; ")}`);
      const minor = Number(price.price ?? 0);
      if (pwyw && minor > want.min * 100) warn(`${k}: product minimum is ${minor / 100} ${currency}; the board minimum is ${want.min} — payments below the product minimum would fail`);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        bad(`${k}: Dodo rejected the API key (${err.status}) — wrong key, or a key from the other mode`);
      } else if (err.status === 404) {
        bad(`${k}: no product ${id} in ${mode}. Products are separate in test and live mode — copy the id from the same mode.`);
      } else {
        bad(`${k}: couldn't check the product (${String(err.status ?? err.message ?? err).slice(0, 80)})`);
      }
    }
  }
}
try {
  const app = new URL(env.APP_URL ?? "");
  console.log(`  ℹ Dodo webhook URL must be: ${app.origin}/api/webhooks/dodo`);
} catch {
  // APP_URL problem already reported
}

// --- 4. Email (Resend) -----------------------------------------------------------------------
section("4 · Email (Resend)");
const rk = env.RESEND_API_KEY ?? "";
const from = env.EMAIL_FROM ?? "";
const fromDomain = (from.match(/@([^>\s]+)/) ?? [])[1]?.toLowerCase();
if (!rk) bad("RESEND_API_KEY is missing (resend.com → API Keys)");
if (!fromDomain) bad('EMAIL_FROM is missing or has no email address, e.g. TopSpot <alerts@topspot.in>');
if (rk && fromDomain === "resend.dev") {
  warn("EMAIL_FROM uses Resend's testing sender (onboarding@resend.dev): emails reach ONLY the email address of your Resend account. Verify your own domain before real users sign up.");
} else if (rk && fromDomain) {
  try {
    const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${rk}` }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 401 || res.status === 403) {
      // A "sending only" key can't list domains — that's fine for the app.
      warn("this Resend key can't list domains (sending-only key) — check in Resend that the domain shows Verified");
    } else if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      bad(`Resend said: ${String(body.message ?? res.status).slice(0, 120)}${res.status === 400 ? " — check RESEND_API_KEY" : ""}`);
    } else {
      const { data = [] } = await res.json();
      const d = data.find((x) => fromDomain === x.name || fromDomain.endsWith(`.${x.name}`));
      if (!d) bad(`${fromDomain} isn't added in Resend (Domains → Add domain)`);
      else if (d.status !== "verified") bad(`${d.name} is "${d.status}" in Resend — add the DNS records it shows, then press Verify`);
      else ok(`${d.name} verified — emails will send from ${from}`);
    }
  } catch (err) {
    bad(`could not reach Resend: ${String(err.message ?? err).slice(0, 120)}`);
  }
}

// --- 5. Link safety (Google Web Risk) ---------------------------------------------------------
// Web Risk is the commercial version of Safe Browsing (the free Safe Browsing API is non-commercial only).
// Uses Google's official test page, which is always reported as malware, so a working key must flag it.
// A wrong / restricted key would send EVERY new website listing to admin review, so that is a failure here.
section("5 · Link safety (Google Web Risk)");
const gk = env.GOOGLE_WEB_RISK_KEY ?? "";
if (env.GOOGLE_SAFE_BROWSING_KEY && !gk) warn("GOOGLE_SAFE_BROWSING_KEY is no longer used — the setting is now GOOGLE_WEB_RISK_KEY");
if (!gk) {
  warn("GOOGLE_WEB_RISK_KEY is not set — new links are not checked for scams/malware (Google Cloud → enable Web Risk API → API key)");
} else {
  try {
    const q = new URLSearchParams({ threatTypes: "MALWARE", uri: "http://testsafebrowsing.appspot.com/s/malware.html", key: gk });
    const res = await fetch(`https://webrisk.googleapis.com/v1/uris:search?${q}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      bad(`Google said ${res.status}: ${String(body.error?.message ?? "").slice(0, 160)} — check the key, that "Web Risk API" is enabled and billing is on`);
    } else {
      const json = await res.json();
      if (json.threat?.threatTypes?.length) ok("key works — Google's test malware page was flagged");
      else bad("key answered but did not flag Google's test malware page — check the key's API restrictions");
    }
  } catch (err) {
    bad(`could not reach Google Web Risk: ${String(err.message ?? err).slice(0, 120)}`);
  }
}

// --- Summary -----------------------------------------------------------------------------------
console.log(`\n${failures ? `✖ ${failures} problem${failures === 1 ? "" : "s"} to fix` : "✔ All checks passed"}${warnings ? ` · ${warnings} warning${warnings === 1 ? "" : "s"}` : ""}\n`);
process.exit(failures ? 1 : 0);

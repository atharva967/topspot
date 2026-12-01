// `npm run secrets` — prints fresh random values for the production secrets. Paste them into Vercel
// (Project → Settings → Environment Variables). Nothing is saved anywhere by this script.
import { randomBytes } from "node:crypto";

const secret = () => randomBytes(32).toString("base64url");

const NOTES = {
  IP_HASH_SALT: "hashes visitor IPs (click counting, rate limits). Changing it later is harmless.",
  LEDGER_REF_SECRET: "makes the public ledger references. NEVER change it after launch (old references would stop matching).",
  RETAKE_LINK_SECRET: "signs 'Retake your spot' links in outbid emails. Changing it breaks links already sent.",
  TOTP_ENCRYPTION_KEY: "encrypts admin 2FA secrets. Changing it means every admin sets up 2FA again.",
  CRON_SECRET: "lets Vercel Cron call /api/cron/*. Vercel sends it automatically once this variable exists.",
};

console.log("\n# TopSpot production secrets — generated " + new Date().toISOString());
console.log("# Copy each line into Vercel → Settings → Environment Variables (Production). Keep them private.\n");
for (const [key, note] of Object.entries(NOTES)) {
  console.log(`# ${note}`);
  console.log(`${key}=${secret()}\n`);
}

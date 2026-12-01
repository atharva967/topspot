/** `npm run admin:grant -- you@company.com` — make a user an admin (they still have to set up 2FA). */
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import { grantAdmin } from "../server/admin/access";

async function main() {
  const email = process.argv[2];
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run admin:grant -- you@company.com");
    process.exit(1);
  }
  const handle = createDb();
  await runMigrations(handle);
  await grantAdmin(handle.db, email, "cli");
  console.log(`✔ ${email.toLowerCase()} is now an admin (${handle.kind}). Log in at /admin and set up 2FA.`);
  await handle.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

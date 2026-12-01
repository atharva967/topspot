/** `npm run db:demo` — local demo data for the boards (refuses to run against a real Postgres). */
import { isPostgresUrl, createDb } from "./client";
import { runMigrations } from "./migrate";
import { seedReferenceData } from "./seed";
import { seedDemo } from "../server/dev/demo";

async function main() {
  if (isPostgresUrl() || process.env.NODE_ENV === "production") {
    throw new Error("Demo data is for the local embedded database only.");
  }
  const h = createDb();
  await runMigrations(h);
  await seedReferenceData(h.db);
  const { bids } = await seedDemo(h.db);
  console.log(bids ? `✔ demo data: ${bids} bids across India + Global boards` : "• demo data already present");
  await h.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

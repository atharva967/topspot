/** Applies SQL migrations from src/db/migrations to the configured database. */
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePg } from "drizzle-orm/postgres-js/migrator";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import path from "node:path";
import { createDb, type DbHandle, type Schema } from "./client";

export const MIGRATIONS_DIR = path.join(process.cwd(), "src", "db", "migrations");

export async function runMigrations(handle: DbHandle): Promise<void> {
  const config = { migrationsFolder: MIGRATIONS_DIR };
  if (handle.kind === "pglite") await migratePglite(handle.db as unknown as PgliteDatabase<Schema>, config);
  else await migratePg(handle.db as unknown as PostgresJsDatabase<Schema>, config);
}

async function main() {
  const handle = createDb();
  await runMigrations(handle);
  console.log(`✔ migrations applied (${handle.kind})`);
  await handle.close();
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

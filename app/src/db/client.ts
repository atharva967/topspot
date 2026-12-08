/**
 * Database client.
 *  - DATABASE_URL=postgres://…  → real Postgres (Neon in production)
 *  - DATABASE_URL unset / "pglite:<dir>" → embedded Postgres (PGlite, WASM) stored in ../.data/pglite
 *    so local development needs no database install.
 */
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { resolveDatabaseUrl } from "../server/staging";

export type Schema = typeof schema;
/** Common type for both drivers (and for transactions, which extend it). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export interface DbHandle {
  db: Db;
  kind: "pglite" | "postgres";
  close: () => Promise<void>;
}

export function pgliteDir(url = resolveDatabaseUrl()): string | null {
  // Default lives OUTSIDE app/ (in the project folder): the dev server watches app/, and the
  // database writing its own files there would trigger endless recompile → reload loops.
  if (!url) return path.join(process.cwd(), "..", ".data", "pglite");
  if (url === "pglite:memory") return null; // in-memory (tests)
  if (url.startsWith("pglite:")) return path.resolve(url.slice("pglite:".length));
  throw new Error(`Unsupported DATABASE_URL (expected postgres://… or pglite:<dir>): ${url.slice(0, 12)}…`);
}

export function isPostgresUrl(url = resolveDatabaseUrl()): url is string {
  return !!url && /^postgres(ql)?:\/\//.test(url);
}

export function createDb(url = resolveDatabaseUrl()): DbHandle {
  if (isPostgresUrl(url)) {
    const client = postgres(url, { prepare: false, max: 5 });
    return { db: drizzlePg(client, { schema }) as unknown as Db, kind: "postgres", close: () => client.end() };
  }
  const dir = pgliteDir(url);
  if (dir) mkdirSync(dir, { recursive: true });
  const client = dir ? new PGlite(dir) : new PGlite();
  return { db: drizzlePglite(client, { schema }) as unknown as Db, kind: "pglite", close: () => client.close() };
}

// Single shared instance for the Next.js server process.
const globalForDb = globalThis as unknown as { __topspotDb?: DbHandle };

export function getDb(): Db {
  if (!globalForDb.__topspotDb) globalForDb.__topspotDb = createDb();
  return globalForDb.__topspotDb.db;
}

/**
 * Health check for uptime monitors (GET /api/health):
 *  - can we reach the database?
 *  - are all database updates (migrations) applied? (issue 1 was the live database missing 2 of them)
 * Answers only "ok / not ok" plus counts — nothing secret.
 */
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import journal from "@/db/migrations/meta/_journal.json";

export interface Health {
  ok: boolean;
  database: "up" | "down";
  migrations: { applied: number | null; expected: number };
}

export const EXPECTED_MIGRATIONS = journal.entries.length;

export async function checkHealth(db: Db, expected = EXPECTED_MIGRATIONS): Promise<Health> {
  try {
    await db.execute(sql`select 1`);
  } catch {
    return { ok: false, database: "down", migrations: { applied: null, expected } };
  }
  let applied: number | null = null;
  try {
    const res = (await db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)) as unknown;
    const rows = (Array.isArray(res) ? res : (res as { rows?: unknown[] }).rows ?? []) as { n: number | string }[];
    applied = Number(rows[0]?.n ?? 0);
  } catch {
    applied = 0; // migrations table missing → nothing applied
  }
  return { ok: applied === expected, database: "up", migrations: { applied, expected } };
}

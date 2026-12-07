import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { env } from "@/server/env";
import { expireStalePayments } from "@/server/payments/expire";
import { rollupClicks } from "@/server/clicks/rollup";
import { pruneRateLimits } from "@/server/security/rate-limit";

const JOBS: Record<string, () => Promise<unknown>> = {
  // Also clears finished rate-limit windows (one daily job keeps us within the Vercel Hobby cron allowance).
  "expire-payments": async () => ({ ...(await expireStalePayments(getDb())), prunedRateLimits: await pruneRateLimits(getDb()) }),
  "rollup-clicks": () => rollupClicks(getDb()),
};

/** GET /api/cron/:job — Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. techspec §12 */
export async function GET(req: Request, ctx: RouteContext<"/api/cron/[job]">) {
  const { job } = await ctx.params;
  const secret = env().CRON_SECRET;
  if (secret ? !sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`) : env().NODE_ENV === "production") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const run = JOBS[job];
  if (!run) return NextResponse.json({ error: "unknown job" }, { status: 404 });
  const started = Date.now();
  const result = await run();
  return NextResponse.json({ job, ms: Date.now() - started, result });
}

/** Constant-time comparison (hashing first makes the lengths equal), so response timing can't reveal the secret. */
function sameSecret(given: string, expected: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(given), h(expected));
}

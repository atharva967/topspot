import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { getPaymentStatus } from "@/server/payments/status";

/** GET /api/payments/:id/status — polled by /success while the webhook lands. */
export async function GET(_req: Request, ctx: RouteContext<"/api/payments/[id]/status">) {
  const { id } = await ctx.params;
  const view = await getPaymentStatus(getDb(), id);
  if (!view) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(view, { headers: { "cache-control": "no-store" } });
}

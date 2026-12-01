/**
 * Admin payments + health tiles (prd F-29, techspec §16 "admin dashboard tiles").
 * Refunds go through the provider; totals only change when its refund webhook arrives (techspec §7.4).
 */
import { and, count, desc, eq, gte, ilike, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { emailLog, listings, payments, reports, webhookEvents } from "@/db/schema";
import { REGION_CODES, type RegionCode } from "../config/regions";
import { getRegionMoney } from "../boards/view";
import type { PaymentProvider } from "../payments/provider";
import { audit } from "./access";

export const PENDING_ALERT_MS = 5 * 60 * 1000;

export interface AdminPaymentRow {
  id: string;
  createdAt: string;
  succeededAt: string | null;
  region: RegionCode;
  amountMinor: number;
  kind: string;
  status: string;
  email: string;
  provider: string;
  providerPaymentId: string | null;
  ledgerRef: string | null;
  listing: { id: string; slug: string; title: string; status: string };
}

const searchSchema = z.object({
  q: z.string().trim().max(200).optional().default(""),
  status: z.enum(["", "created", "succeeded", "failed", "expired", "refunded", "disputed"]).optional().default(""),
  region: z.enum(["", "in", "global"]).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});
export type PaymentSearch = z.input<typeof searchSchema>;
export const ADMIN_PAGE_SIZE = 50;

export async function searchPayments(db: Db, tenantId: string, raw: PaymentSearch): Promise<{ rows: AdminPaymentRow[]; total: number; page: number }> {
  const f = searchSchema.parse(raw);
  const conds: (SQL | undefined)[] = [eq(payments.tenantId, tenantId)];
  if (f.status) conds.push(eq(payments.status, f.status));
  if (f.region) conds.push(eq(payments.region, f.region));
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conds.push(
      or(
        ilike(payments.email, like),
        eq(payments.ledgerRef, f.q),
        eq(payments.providerPaymentId, f.q),
        sql`${payments.id}::text = ${f.q}`,
        ilike(listings.slug, like),
        ilike(listings.title, like),
      ),
    );
  }
  const where = and(...conds);
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({ p: payments, l: { id: listings.id, slug: listings.slug, title: listings.title, status: listings.status } })
      .from(payments)
      .innerJoin(listings, eq(listings.id, payments.listingId))
      .where(where)
      .orderBy(desc(payments.createdAt))
      .limit(ADMIN_PAGE_SIZE)
      .offset((f.page - 1) * ADMIN_PAGE_SIZE),
    db.select({ n: count() }).from(payments).innerJoin(listings, eq(listings.id, payments.listingId)).where(where),
  ]);
  return {
    page: f.page,
    total: n,
    rows: rows.map(({ p, l }) => ({
      id: p.id,
      createdAt: p.createdAt.toISOString(),
      succeededAt: p.succeededAt?.toISOString() ?? null,
      region: p.region as RegionCode,
      amountMinor: p.amountMinor,
      kind: p.kind,
      status: p.status,
      email: p.email,
      provider: p.provider,
      providerPaymentId: p.providerPaymentId,
      ledgerRef: p.ledgerRef,
      listing: l,
    })),
  };
}

export type RefundResult = { ok: true; message: string } | { ok: false; message: string };

export async function refundPayment(
  deps: { db: Db; provider: Pick<PaymentProvider, "refund">; now?: () => Date },
  actor: string,
  paymentId: string,
  rawReason: string,
): Promise<RefundResult> {
  const reason = rawReason.trim();
  if (reason.length < 3 || reason.length > 300) return { ok: false, message: "Add a short reason for the refund." };
  const [p] = await deps.db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p) return { ok: false, message: "Payment not found." };
  if (p.status !== "succeeded" || !p.providerPaymentId) return { ok: false, message: `Only succeeded payments can be refunded (this one is ${p.status}).` };
  const now = deps.now?.() ?? new Date();
  try {
    await deps.provider.refund(p.providerPaymentId, reason);
  } catch (err) {
    await audit(deps.db, actor, "refund_request_failed", p.id, { error: String(err), reason }, now);
    return { ok: false, message: "The payment provider refused the refund. Details are in the audit log." };
  }
  await audit(deps.db, actor, "refund_requested", p.id, { reason, amountMinor: p.amountMinor, region: p.region }, now);
  return { ok: true, message: "Refund requested. The ranks update when the provider confirms it (usually within a minute)." };
}

export interface AdminOverview {
  money: { region: RegionCode; raisedUnits: number; raisedTodayUnits: number }[];
  pendingStuck: number;
  disputesOpen: number;
  webhookErrors7d: number;
  emailFailures7d: number;
  openReports: number;
  flaggedUnreviewed: number;
}

export async function getAdminOverview(db: Db, tenantId: string, now = new Date()): Promise<AdminOverview> {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const [money, [stuck], [disputes], [hooks], [mails], [open], [flagged]] = await Promise.all([
    Promise.all(REGION_CODES.map(async (region) => ({ region, ...(await getRegionMoney(db, tenantId, region, now)) }))),
    db
      .select({ n: count() })
      .from(payments)
      .where(
        and(
          eq(payments.tenantId, tenantId),
          eq(payments.status, "created"),
          lt(payments.createdAt, new Date(now.getTime() - PENDING_ALERT_MS)),
          gte(payments.createdAt, new Date(now.getTime() - 86_400_000)),
        ),
      ),
    db.select({ n: count() }).from(payments).where(and(eq(payments.tenantId, tenantId), eq(payments.status, "disputed"))),
    db.select({ n: count() }).from(webhookEvents).where(and(isNotNull(webhookEvents.error), gte(webhookEvents.receivedAt, weekAgo))),
    db.select({ n: count() }).from(emailLog).where(and(eq(emailLog.status, "failed"), gte(emailLog.createdAt, weekAgo))),
    db.select({ n: count() }).from(reports).where(isNull(reports.resolvedAt)),
    db
      .select({ n: count() })
      .from(listings)
      .where(and(eq(listings.tenantId, tenantId), isNull(listings.reviewedAt), sql`${listings.moderation}->>'verdict' = 'review'`, sql`${listings.status} in ('live','hidden')`)),
  ]);
  return {
    money,
    pendingStuck: stuck.n,
    disputesOpen: disputes.n,
    webhookErrors7d: hooks.n,
    emailFailures7d: mails.n,
    openReports: open.n,
    flaggedUnreviewed: flagged.n,
  };
}

export async function recentWebhookErrors(db: Db, limit = 20) {
  return db
    .select({ id: webhookEvents.id, provider: webhookEvents.provider, type: webhookEvents.type, error: webhookEvents.error, at: webhookEvents.receivedAt })
    .from(webhookEvents)
    .where(isNotNull(webhookEvents.error))
    .orderBy(desc(webhookEvents.receivedAt))
    .limit(limit);
}

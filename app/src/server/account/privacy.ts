/**
 * Data rights (prd F-30; India DPDP Act 2023 §11–12, GDPR Art. 15/17/20):
 *  - export: everything we hold about an email, as JSON
 *  - delete: erase the account, sessions, alert subscriptions and email copies
 * Payment records are kept (tax/accounting law) and listings stay on the boards (they are public ads that
 * were paid for); both are explained on the Privacy page and in the delete confirmation.
 */
import { createHash } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertSubscriptions, auditLog, emailLog, listings, loginTokens, payments, sessions, users } from "@/db/schema";

const lower = (e: string) => e.trim().toLowerCase();

export async function exportMyData(db: Db, email: string, now = new Date()) {
  const e = lower(email);
  const [account] = await db
    .select({ id: users.id, email: users.email, role: users.role, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt, totpEnabledAt: users.totpEnabledAt })
    .from(users)
    .where(eq(users.email, e));

  const [owned, paid, alerts, emails, activeSessions] = await Promise.all([
    db
      .select({ slug: listings.slug, title: listings.title, url: listings.url, tagline: listings.tagline, description: listings.description, status: listings.status, createdAt: listings.createdAt })
      .from(listings)
      .where(sql`lower(${listings.ownerEmail}) = ${e}`)
      .orderBy(asc(listings.createdAt)),
    db
      .select({
        createdAt: payments.createdAt,
        succeededAt: payments.succeededAt,
        region: payments.region,
        currency: payments.currency,
        amountMinor: payments.amountMinor,
        kind: payments.kind,
        status: payments.status,
        ledgerRef: payments.ledgerRef,
        listing: listings.slug,
      })
      .from(payments)
      .leftJoin(listings, eq(listings.id, payments.listingId))
      .where(sql`lower(${payments.email}) = ${e}`)
      .orderBy(asc(payments.createdAt)),
    db
      .select({ listing: listings.slug, channel: alertSubscriptions.channel, rules: alertSubscriptions.rules, mutedUntil: alertSubscriptions.mutedUntil, createdAt: alertSubscriptions.createdAt })
      .from(alertSubscriptions)
      .leftJoin(listings, eq(listings.id, alertSubscriptions.listingId))
      .where(eq(alertSubscriptions.target, e)),
    db
      .select({ kind: emailLog.kind, subject: emailLog.subject, status: emailLog.status, createdAt: emailLog.createdAt })
      .from(emailLog)
      .where(eq(emailLog.to, e))
      .orderBy(desc(emailLog.createdAt)),
    account
      ? db.select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.userId, account.id))
      : Promise.resolve([]),
  ]);

  return {
    about: "Your data on TopSpot, as of the time below. Amounts are in minor units (paise / cents).",
    exportedAt: now.toISOString(),
    account: account
      ? { email: account.email, role: account.role, createdAt: account.createdAt, lastLoginAt: account.lastLoginAt, twoFactorEnabled: !!account.totpEnabledAt }
      : { email: e, note: "No login account — only payment/listing records." },
    listingsYouOwn: owned,
    paymentsYouMade: paid,
    alertSubscriptions: alerts,
    emailsWeSentYou: emails,
    loginSessions: activeSessions,
  };
}

export const DELETE_CONFIRM_WORD = "DELETE";

export type DeleteResult = { ok: true; removed: { alerts: number; emails: number; sessions: number } } | { ok: false; message: string };

/**
 * `adminEmails` must be the ADMIN_EMAILS allowlist: those people are admins too, and deleting the account would
 * wipe their authenticator, letting anyone with just their mailbox re-enrol 2FA and take over the admin console.
 */
export async function deleteMyAccount(
  db: Db,
  email: string,
  confirm: string,
  now = new Date(),
  adminEmails: Set<string> = new Set(),
): Promise<DeleteResult> {
  if (confirm.trim().toUpperCase() !== DELETE_CONFIRM_WORD) return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.` };
  const e = lower(email);
  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, role: users.role, totpSecretEnc: users.totpSecretEnc }).from(users).where(eq(users.email, e));
    // Any admin (by role or by ADMIN_EMAILS), or anyone with an authenticator set up, can't self-delete here.
    if (u?.role === "admin" || adminEmails.has(e) || u?.totpSecretEnc) {
      return { ok: false as const, message: "Admin accounts can't delete themselves here — ask another admin." };
    }
    const alerts = await tx.delete(alertSubscriptions).where(eq(alertSubscriptions.target, e)).returning({ id: alertSubscriptions.id });
    const emails = await tx.delete(emailLog).where(eq(emailLog.to, e)).returning({ id: emailLog.id });
    await tx.delete(loginTokens).where(eq(loginTokens.email, e));
    const sess = u ? await tx.delete(sessions).where(eq(sessions.userId, u.id)).returning({ id: sessions.id }) : [];
    if (u) await tx.delete(users).where(eq(users.id, u.id));
    // The audit entry must not undo the erasure: it records a one-way hash of the email, not the email.
    await tx.insert(auditLog).values({
      actor: "self",
      action: "account_deleted",
      target: createHash("sha256").update(e).digest("hex").slice(0, 16),
      data: { alerts: alerts.length, emails: emails.length, sessions: sess.length },
      createdAt: now,
    });
    return { ok: true as const, removed: { alerts: alerts.length, emails: emails.length, sessions: sess.length } };
  });
}

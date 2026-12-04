/**
 * Who may use /admin and how they prove it (techspec §13: admin TOTP 2FA, audit-logged).
 *  - admin = users.role 'admin' OR email listed in ADMIN_EMAILS
 *  - every admin must set up an authenticator app before seeing anything
 *  - each session re-checks a 6-digit code every 12 hours; 5 wrong codes in 10 minutes lock 2FA for 10 minutes
 * Pure DB logic (no Next.js) so it can be tested; the page/action guard lives in ./guard.ts.
 */
import { and, count, eq, gte } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog, sessions, users } from "@/db/schema";
import type { SessionUser } from "../auth/magic-link";
import { decryptSecret, encryptSecret, newTotpSecret, otpauthUri, verifyTotp } from "../auth/totp";

export const MFA_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_2FA_FAILURES = 5;
export const FAILURE_WINDOW_MS = 10 * 60 * 1000;

export type AdminState = "not_admin" | "needs_setup" | "needs_code" | "ok";

export function parseAdminEmails(list: string): Set<string> {
  return new Set(
    list
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@")),
  );
}

export function isAdmin(user: Pick<SessionUser, "email" | "role">, adminEmails: Set<string>): boolean {
  return user.role === "admin" || adminEmails.has(user.email.toLowerCase());
}

export function adminState(user: SessionUser, adminEmails: Set<string>, now = new Date()): AdminState {
  if (!isAdmin(user, adminEmails)) return "not_admin";
  if (!user.totpEnabled) return "needs_setup";
  if (!user.mfaAt || now.getTime() - user.mfaAt.getTime() > MFA_TTL_MS) return "needs_code";
  return "ok";
}

export async function audit(db: Db, actor: string, action: string, target: string | null, data?: Record<string, unknown>, now = new Date()) {
  await db.insert(auditLog).values({ actor, action, target, data: data ?? null, createdAt: now });
}

/** Creates (or re-shows) the pending secret for an admin who hasn't finished setup. */
export async function beginTotpSetup(db: Db, user: SessionUser, key: string): Promise<{ secret: string; uri: string } | { error: string }> {
  const [u] = await db.select({ enc: users.totpSecretEnc, enabledAt: users.totpEnabledAt }).from(users).where(eq(users.id, user.id));
  if (!u) return { error: "Unknown user." };
  if (u.enabledAt) return { error: "2FA is already set up." };
  let secret: string | null = null;
  if (u.enc) {
    try {
      secret = decryptSecret(u.enc, key);
    } catch {
      secret = null; // key rotated: start over
    }
  }
  if (!secret) {
    secret = newTotpSecret();
    await db.update(users).set({ totpSecretEnc: encryptSecret(secret, key), totpLastStep: null }).where(eq(users.id, user.id));
  }
  return { secret, uri: otpauthUri(secret, user.email) };
}

async function recentFailures(db: Db, email: string, now: Date): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.actor, email), eq(auditLog.action, "admin_2fa_failed"), gte(auditLog.createdAt, new Date(now.getTime() - FAILURE_WINDOW_MS))));
  return r?.n ?? 0;
}

export type CodeResult = { ok: true } | { ok: false; reason: "invalid" | "locked" | "not_admin" | "not_set_up" };

/**
 * Checks a 6-digit code for this session. Used both to finish setup (`setup: true`, enables 2FA)
 * and for the regular 12-hourly check. On success the session is marked as 2FA-verified.
 */
export async function submitTotpCode(
  db: Db,
  user: SessionUser,
  code: string,
  opts: { key: string; adminEmails: Set<string>; setup?: boolean; now?: Date },
): Promise<CodeResult> {
  const now = opts.now ?? new Date();
  if (!isAdmin(user, opts.adminEmails)) return { ok: false, reason: "not_admin" };
  // One transaction holding this user's row lock: parallel guesses queue up behind each other, so each one sees
  // every earlier failure and the 5-per-10-minutes lockout (and the code-replay check) can't be raced.
  return db.transaction(async (tx): Promise<CodeResult> => {
    const [u] = await tx
      .select({ enc: users.totpSecretEnc, enabledAt: users.totpEnabledAt, lastStep: users.totpLastStep })
      .from(users)
      .where(eq(users.id, user.id))
      .for("update");
    if ((await recentFailures(tx, user.email, now)) >= MAX_2FA_FAILURES) return { ok: false, reason: "locked" };
    if (!u?.enc || (!opts.setup && !u.enabledAt) || (opts.setup && u.enabledAt)) return { ok: false, reason: "not_set_up" };

    let secret: string;
    try {
      secret = decryptSecret(u.enc, opts.key);
    } catch {
      return { ok: false, reason: "not_set_up" };
    }
    const step = verifyTotp(secret, code, now.getTime(), u.lastStep);
    if (step === null) {
      await audit(tx, user.email, "admin_2fa_failed", user.id, { setup: !!opts.setup }, now);
      return { ok: false, reason: (await recentFailures(tx, user.email, now)) >= MAX_2FA_FAILURES ? "locked" : "invalid" };
    }
    await tx
      .update(users)
      .set({ totpLastStep: step, ...(opts.setup ? { totpEnabledAt: now } : {}) })
      .where(eq(users.id, user.id));
    await tx.update(sessions).set({ mfaAt: now }).where(eq(sessions.id, user.sessionId));
    await audit(tx, user.email, opts.setup ? "admin_2fa_enabled" : "admin_2fa_ok", user.id, undefined, now);
    return { ok: true };
  });
}

/** CLI/bootstrap: make an existing (or new) user an admin. */
export async function grantAdmin(db: Db, email: string, actor = "cli"): Promise<void> {
  const e = email.trim().toLowerCase();
  await db.insert(users).values({ email: e, role: "admin" }).onConflictDoUpdate({ target: users.email, set: { role: "admin" } });
  await audit(db, actor, "admin_granted", e);
}

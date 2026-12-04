/**
 * Passwordless owner login (prd F-18, appflow §4.4).
 *  - magic links: 32 random bytes, single use, 15 minutes, stored only as SHA-256 hashes
 *  - sessions: 32 random bytes in an httpOnly cookie, 30 days, stored only as hashes
 *  - at most 5 links per mailbox and 10 per caller per 15 minutes; responses never reveal whether an email has listings
 * (techspec planned Better Auth; this ~150-line module covers the same flow without the dependency.)
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { loginTokens, sessions, users } from "@/db/schema";
import { sendEmail, type EmailTransport } from "../email/send";
import { magicLinkEmail } from "../email/templates";
import { hitAll, LIMITS, mailboxKey, type LimitName } from "../security/rate-limit";

export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_LINKS_PER_WINDOW = LIMITS.loginPerMailbox.max;

export const randomToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Only allow redirects to our own dashboard / admin pages (no open redirects). */
export function safeNextPath(p: string | null | undefined): string {
  if (!p || !/^\/(dashboard|admin)(\/|\?|$)/.test(p) || p.startsWith("//") || /[\\\s]/.test(p)) return "/dashboard";
  return p.slice(0, 200);
}

const emailSchema = z.email().max(254);

export type RequestLinkResult = { ok: true } | { ok: false; code: "INVALID_EMAIL" | "RATE_LIMITED"; message: string };

export async function requestMagicLink(
  deps: { db: Db; email: EmailTransport; appUrl: string; now?: () => Date },
  input: { email: unknown; next?: string | null; ipHash?: string | null },
): Promise<RequestLinkResult> {
  const parsed = emailSchema.safeParse(typeof input.email === "string" ? input.email.trim().toLowerCase() : input.email);
  if (!parsed.success) return { ok: false, code: "INVALID_EMAIL", message: "Enter a valid email address." };
  const email = parsed.data;
  const now = deps.now?.() ?? new Date();

  // Atomic counters (parallel requests can't slip past), per mailbox so "a+1@x" and "a+2@x" share one budget,
  // and per caller so one script can't spray links at many addresses (audit issue 13).
  const limit = await hitAll(
    deps.db,
    [
      ["loginPerMailbox", mailboxKey(email)],
      ...(input.ipHash !== undefined ? ([["loginPerIp", input.ipHash]] as [LimitName, string | null][]) : []),
    ],
    now,
  );
  if (!limit.ok) return { ok: false, code: "RATE_LIMITED", message: "Too many login links requested. Try again in a few minutes." };

  const token = randomToken();
  await deps.db.insert(loginTokens).values({
    id: hashToken(token),
    email,
    nextPath: safeNextPath(input.next),
    createdAt: now,
    expiresAt: new Date(now.getTime() + LOGIN_TOKEN_TTL_MS),
    ipHash: input.ipHash ?? null,
  });
  const mail = magicLinkEmail({ url: `${deps.appUrl}/auth/verify?t=${token}`, minutes: LOGIN_TOKEN_TTL_MS / 60_000 });
  await sendEmail(deps.db, deps.email, { kind: "magic_link", to: email, ...mail });
  return { ok: true };
}

export type ConsumeResult =
  | { ok: true; sessionToken: string; userId: string; email: string; next: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" | "used" };

export async function consumeMagicLink(
  db: Db,
  token: string,
  meta: { ipHash?: string | null; uaHash?: string | null; now?: Date } = {},
): Promise<ConsumeResult> {
  const now = meta.now ?? new Date();
  if (!token || token.length > 200) return { ok: false, reason: "invalid" };
  const id = hashToken(token);
  const [row] = await db.select().from(loginTokens).where(eq(loginTokens.id, id));
  if (!row) return { ok: false, reason: "invalid" };
  if (row.usedAt) return { ok: false, reason: "used" };
  if (row.expiresAt <= now) return { ok: false, reason: "expired" };

  // Single use, race-safe: only one request can flip used_at.
  const claimed = await db
    .update(loginTokens)
    .set({ usedAt: now })
    .where(and(eq(loginTokens.id, id), isNull(loginTokens.usedAt)))
    .returning({ id: loginTokens.id });
  if (!claimed.length) return { ok: false, reason: "used" };

  await db.insert(users).values({ email: row.email, lastLoginAt: now }).onConflictDoUpdate({ target: users.email, set: { lastLoginAt: now } });
  const [user] = await db.select().from(users).where(eq(users.email, row.email));

  const sessionToken = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.insert(sessions).values({ id: hashToken(sessionToken), userId: user.id, createdAt: now, expiresAt, ipHash: meta.ipHash ?? null, uaHash: meta.uaHash ?? null });
  return { ok: true, sessionToken, userId: user.id, email: user.email, next: safeNextPath(row.nextPath), expiresAt };
}

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  /** sha256 of the session token (= sessions.id). */
  sessionId: string;
  /** When this session last passed the admin 2FA check (null = never). */
  mfaAt: Date | null;
  totpEnabled: boolean;
}

export async function getSessionUser(db: Db, sessionToken: string | null | undefined, now = new Date()): Promise<SessionUser | null> {
  if (!sessionToken || sessionToken.length > 200) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email, role: users.role, sessionId: sessions.id, mfaAt: sessions.mfaAt, totpEnabledAt: users.totpEnabledAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(sessionToken)), gt(sessions.expiresAt, now)));
  if (!row) return null;
  const { totpEnabledAt, ...rest } = row;
  return { ...rest, totpEnabled: totpEnabledAt !== null };
}

export async function destroySession(db: Db, sessionToken: string | null | undefined): Promise<void> {
  if (!sessionToken) return;
  await db.delete(sessions).where(eq(sessions.id, hashToken(sessionToken)));
}

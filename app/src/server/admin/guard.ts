import "server-only";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { currentUser } from "../auth/session";
import type { SessionUser } from "../auth/magic-link";
import { env } from "../env";
import { getProvider } from "../payments";
import { publishBoardUpdate } from "../realtime/bus";
import { emailTransport } from "../deps";
import { adminState, parseAdminEmails } from "./access";
import type { ModerationDeps } from "./moderation";

export const adminEmails = () => parseAdminEmails(env().ADMIN_EMAILS);

/**
 * For /admin pages (call inside <Suspense>). Not signed in → login; not an admin → 404 (the console's
 * existence isn't revealed); no 2FA yet → setup; 2FA older than 12 h → code prompt.
 */
export async function requireAdmin(path: string): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  const state = adminState(user, adminEmails());
  if (state === "not_admin") notFound();
  if (state === "needs_setup") redirect("/admin/2fa/setup");
  if (state === "needs_code") redirect(`/admin/2fa?next=${encodeURIComponent(path)}`);
  return user;
}

/** For admin server actions: the fully verified admin, or null (actions re-check; pages aren't enough). */
export async function adminActor(): Promise<SessionUser | null> {
  const user = await currentUser();
  return user && adminState(user, adminEmails()) === "ok" ? user : null;
}

export function moderationDeps(): ModerationDeps {
  return {
    db: getDb(),
    provider: getProvider(),
    email: emailTransport(),
    appUrl: env().APP_URL,
    publish: (region) => publishBoardUpdate({ region, boardKeys: [], newLeaders: [], at: new Date().toISOString() }),
  };
}

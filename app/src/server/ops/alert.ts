/**
 * Error alerts: when the live site hits an unexpected error (a page crashes, a payment webhook fails),
 * every admin in ADMIN_EMAILS gets a short email, so problems are seen before customers report them.
 *
 *  - Only in production with RESEND_API_KEY set; otherwise it only logs.
 *  - Sent straight through Resend, not via email_log: the database may be the thing that is failing.
 *  - Throttled per server instance: the same error at most once per 15 minutes, at most 10 alerts per hour.
 *  - Never throws: reporting an error must not cause another one.
 */
import { resendTransport, type EmailTransport } from "../email/send";
import { esc } from "../email/templates";
import { parseAdminEmails } from "../admin/access";

export const SAME_ERROR_WINDOW_MS = 15 * 60 * 1000;
export const MAX_ALERTS_PER_HOUR = 10;

export interface AlertConfig {
  production: boolean;
  resendApiKey?: string;
  from: string;
  adminEmails: string;
  appUrl: string;
}

export interface Throttle {
  lastSent: Map<string, number>;
  sentTimes: number[];
}

export function newThrottle(): Throttle {
  return { lastSent: new Map(), sentTimes: [] };
}

/** One line that identifies "the same error" (kind + first line of the message, numbers/ids blurred). */
export function errorSignature(kind: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const first = (msg.split("\n")[0] ?? "").replace(/[0-9a-f]{8,}|\d+/gi, "#").slice(0, 160);
  return `${kind}|${first}`;
}

/** true = send now (and records it); false = suppressed by the throttle. */
export function shouldSend(t: Throttle, signature: string, now: number): boolean {
  t.sentTimes = t.sentTimes.filter((s) => now - s < 60 * 60 * 1000);
  const last = t.lastSent.get(signature);
  if (last !== undefined && now - last < SAME_ERROR_WINDOW_MS) return false;
  if (t.sentTimes.length >= MAX_ALERTS_PER_HOUR) return false;
  t.lastSent.set(signature, now);
  t.sentTimes.push(now);
  if (t.lastSent.size > 500) t.lastSent.clear();
  return true;
}

export function alertEmail(kind: string, err: unknown, context: Record<string, string | undefined>, appUrl: string) {
  const e = err instanceof Error ? err : new Error(String(err));
  const digest = (err as { digest?: unknown })?.digest;
  const stack = (e.stack ?? "").split("\n").slice(0, 12).join("\n");
  const rows = Object.entries({ ...context, digest: typeof digest === "string" ? digest : undefined }).filter(([, v]) => v);
  const host = (() => {
    try {
      return new URL(appUrl).host;
    } catch {
      return appUrl;
    }
  })();
  const subject = `[TopSpot alert] ${kind}: ${e.message.split("\n")[0]?.slice(0, 90) ?? "error"}`;
  const text = [
    `Something failed on ${host}.`,
    "",
    `What: ${kind}`,
    `Error: ${e.message}`,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    stack,
    "",
    "Full logs: Vercel → topspot-344e → Logs. The same error is emailed at most once every 15 minutes.",
  ].join("\n");
  const html = `<p>Something failed on <b>${esc(host)}</b>.</p>
<p><b>What:</b> ${esc(kind)}<br><b>Error:</b> ${esc(e.message)}</p>
${rows.length ? `<p>${rows.map(([k, v]) => `<b>${esc(k)}:</b> ${esc(String(v))}`).join("<br>")}</p>` : ""}
<pre style="font-size:12px;background:#f4f4f5;padding:10px;overflow:auto">${esc(stack)}</pre>
<p style="color:#666;font-size:12px">Full logs: Vercel → topspot-344e → Logs. The same error is emailed at most once every 15 minutes.</p>`;
  return { subject, text, html };
}

const globalThrottle = newThrottle();

/** Logs the error and, in production, emails the admins (throttled). */
export async function alertAdmins(
  kind: string,
  err: unknown,
  context: Record<string, string | undefined> = {},
  deps: { config?: AlertConfig; transport?: EmailTransport; throttle?: Throttle; now?: number } = {},
): Promise<{ sent: number }> {
  try {
    console.error(`[alert:${kind}]`, context, err);
    const config = deps.config ?? (await loadConfig());
    if (!config || !config.production || !config.resendApiKey) return { sent: 0 };
    const to = [...parseAdminEmails(config.adminEmails)];
    if (to.length === 0) return { sent: 0 };
    if (!shouldSend(deps.throttle ?? globalThrottle, errorSignature(kind, err), deps.now ?? Date.now())) return { sent: 0 };

    const transport = deps.transport ?? resendTransport(config.resendApiKey, config.from);
    const { subject, text, html } = alertEmail(kind, err, context, config.appUrl);
    let sent = 0;
    for (const address of to) {
      try {
        await transport.send({ kind: "other", to: address, subject, text, html });
        sent++;
      } catch (sendErr) {
        console.error("[alert] could not email", sendErr);
      }
    }
    return { sent };
  } catch (inner) {
    console.error("[alert] reporting failed", inner);
    return { sent: 0 };
  }
}

async function loadConfig(): Promise<AlertConfig | null> {
  try {
    const { env } = await import("../env");
    const e = env();
    return {
      production: e.NODE_ENV === "production" && !e.localPreview,
      resendApiKey: e.RESEND_API_KEY,
      from: e.EMAIL_FROM,
      adminEmails: e.ADMIN_EMAILS,
      appUrl: e.APP_URL,
    };
  } catch {
    return null; // env itself is broken: logging above is all we can do
  }
}

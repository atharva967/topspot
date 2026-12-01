/**
 * Email sending. Every message is written to `email_log` (audit trail + dev mailbox at /dev/mail).
 *  - RESEND_API_KEY set → delivered via Resend's HTTP API
 *  - otherwise          → "dev" transport: logged only, never leaves the machine
 */
import type { Db } from "@/db/client";
import { emailLog } from "@/db/schema";

export interface EmailMessage {
  kind: "receipt" | "outbid" | "magic_link" | "moderation" | "other";
  to: string;
  subject: string;
  html: string;
  text: string;
  listingId?: string | null;
  headers?: Record<string, string>;
}

export interface EmailTransport {
  name: "resend" | "dev";
  send(msg: EmailMessage): Promise<{ id: string | null }>;
}

export function devTransport(): EmailTransport {
  return { name: "dev", send: async () => ({ id: null }) };
}

export function resendTransport(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): EmailTransport {
  return {
    name: "resend",
    async send(msg) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const json = (await res.json()) as { id?: string };
      return { id: json.id ?? null };
    },
  };
}

export async function sendEmail(db: Db, transport: EmailTransport, msg: EmailMessage): Promise<{ ok: boolean; logId: number }> {
  let providerId: string | null = null;
  let error: string | null = null;
  try {
    providerId = (await transport.send(msg)).id;
  } catch (err) {
    error = (err as Error).message.slice(0, 1000);
    console.error(`[email] ${msg.kind} to ${msg.to.replace(/(.).*@/, "$1***@")} failed: ${error}`);
  }
  const [row] = await db
    .insert(emailLog)
    .values({
      kind: msg.kind,
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      provider: transport.name,
      providerId,
      status: error ? "failed" : "sent",
      error,
      listingId: msg.listingId ?? null,
    })
    .returning({ id: emailLog.id });
  return { ok: !error, logId: row.id };
}

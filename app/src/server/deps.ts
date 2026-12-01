import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { runPostPaymentTasks, type PostPaymentDeps } from "./alerts/post-payment";
import type { StartClaimDeps } from "./claims/start-claim";
import { hashForAbuse } from "./claims/start-claim";
import { devTransport, resendTransport, type EmailTransport } from "./email/send";
import { env } from "./env";
import { makeMetadataFetcher } from "./listings/metadata";
import { makeSafeBrowsingCheck } from "./listings/moderation";
import type { ApplyDeps, ApplyResult } from "./payments/apply-payment";
import { getProvider } from "./payments";
import { publishBoardUpdate } from "./realtime/bus";

/** Wires real dependencies for request handlers. Tests build their own. */
export async function claimDeps(): Promise<StartClaimDeps> {
  const e = env();
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
  return {
    db: getDb(),
    provider: getProvider(),
    appUrl: e.APP_URL,
    fetchMetadata: makeMetadataFetcher(),
    safeBrowsing: makeSafeBrowsingCheck(e.GOOGLE_SAFE_BROWSING_KEY),
    ipHash: hashForAbuse(ip, e.IP_HASH_SALT),
    uaHash: hashForAbuse(h.get("user-agent"), e.IP_HASH_SALT),
    retakeSecret: e.RETAKE_LINK_SECRET,
  };
}

export function emailTransport(): EmailTransport {
  const e = env();
  return e.RESEND_API_KEY ? resendTransport(e.RESEND_API_KEY, e.EMAIL_FROM) : devTransport();
}

export function postPaymentDeps(): PostPaymentDeps {
  const e = env();
  return { db: getDb(), email: emailTransport(), appUrl: e.APP_URL, linkSecret: e.RETAKE_LINK_SECRET };
}

/** After a payment commits: push live updates now; send receipt + outbid alerts after the response. */
export async function onPaymentApplied(result: Extract<ApplyResult, { status: "applied" }>): Promise<void> {
  publishBoardUpdate({
    region: result.region,
    boardKeys: result.boards.map((b) => b.boardKey),
    newLeaders: result.boards.filter((b) => b.newLeader && b.newLeader !== b.previousLeader).map((b) => ({ boardKey: b.boardKey, listingId: b.newLeader! })),
    at: new Date().toISOString(),
  });
  const deps = postPaymentDeps();
  try {
    after(() => runPostPaymentTasks(deps, result));
  } catch {
    // outside a request scope (scripts): run inline
    await runPostPaymentTasks(deps, result);
  }
}

export function applyDeps(): ApplyDeps {
  return { db: getDb(), ledgerSecret: env().LEDGER_REF_SECRET, afterCommit: onPaymentApplied };
}

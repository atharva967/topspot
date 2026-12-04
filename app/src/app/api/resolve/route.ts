import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { hashForAbuse } from "@/server/claims/start-claim";
import { resolveClaimInput } from "@/server/claims/resolve-input";
import { env } from "@/server/env";
import { makeMetadataFetcher, type ListingMetadata } from "@/server/listings/metadata";
import { clientKey } from "@/server/security/client-ip";

/** Tiny in-process cache so typing doesn't refetch the same site (10 min, 500 entries). */
const cache = new Map<string, { at: number; meta: ListingMetadata }>();
const fetchMetadata = makeMetadataFetcher({ timeoutMs: 3500 });

/**
 * GET /api/resolve?input=acme.in — what the claim box shows while typing (logic and limits in
 * src/server/claims/resolve-input.ts).
 */
export async function GET(req: Request) {
  const input = new URL(req.url).searchParams.get("input") ?? "";
  const caller = hashForAbuse(clientKey(req.headers), env().IP_HASH_SALT);
  const res = await resolveClaimInput({ db: getDb(), fetchMetadata, caller, cache }, input);
  return NextResponse.json(res.body, { status: res.status, headers: res.headers });
}

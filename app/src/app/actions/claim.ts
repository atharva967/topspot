"use server";

import { redirect } from "next/navigation";
import { startClaim, type StartClaimResult } from "@/server/claims/start-claim";
import { claimDeps } from "@/server/deps";

export type ClaimFormState = Extract<StartClaimResult, { ok: false }> | null;

/** Server action behind the claim form (prd F-10…F-14). Redirects to the provider's checkout on success. */
export async function startClaimAction(_prev: ClaimFormState, form: FormData): Promise<ClaimFormState> {
  const result = await startClaim(await claimDeps(), {
    input: form.get("input"),
    region: form.get("region"),
    amountUnits: form.get("amountUnits"),
    categorySlug: form.get("categorySlug"),
    city: form.get("city") || null,
    email: form.get("email"),
    termsAccepted: form.get("termsAccepted") === "on" ? true : undefined,
    retakeToken: (form.get("retakeToken") as string | null) || null,
  });
  if (!result.ok) return result;
  redirect(result.checkoutUrl);
}

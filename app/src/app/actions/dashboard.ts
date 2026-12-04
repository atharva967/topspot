"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteMyAccount } from "@/server/account/privacy";
import { adminEmails } from "@/server/admin/guard";
import { getDb } from "@/db/client";
import { currentUser, signOut } from "@/server/auth/session";
import { updateAlertSettings, updateListing, type MutationResult } from "@/server/dashboard/mutations";

export type FormResult = MutationResult | null;

export async function saveListingAction(_prev: FormResult, form: FormData): Promise<FormResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please log in again." };
  const res = await updateListing(getDb(), user.email, {
    listingId: form.get("listingId"),
    title: form.get("title"),
    tagline: form.get("tagline") ?? "",
    description: form.get("description") ?? "",
    logoUrl: form.get("logoUrl") ?? "",
    categorySlug: form.get("categorySlug"),
    city: form.get("city") ?? "",
  });
  if (res.ok) revalidatePath("/dashboard", "layout");
  return res;
}

export async function saveAlertsAction(_prev: FormResult, form: FormData): Promise<FormResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please log in again." };
  const res = await updateAlertSettings(getDb(), user.email, {
    listingId: form.get("listingId"),
    lostFirst: form.get("lostFirst") === "on",
    todayCrownLost: form.get("todayCrownLost") === "on",
    leftTop: Number(form.get("leftTop") ?? 0),
    pause: form.get("pause") ?? "none",
  });
  // React resets the form to its defaultValues after an action, so refresh them or it shows the old settings.
  if (res.ok) revalidatePath("/dashboard", "layout");
  return res;
}

export type DeleteAccountState = { ok: false; message: string } | null;

/** DPDP/GDPR erasure from the dashboard. Keeps payment records (legal) and public listings; see privacy.ts. */
export async function deleteAccountAction(_prev: DeleteAccountState, form: FormData): Promise<DeleteAccountState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please log in again." };
  const res = await deleteMyAccount(getDb(), user.email, String(form.get("confirm") ?? ""), new Date(), adminEmails());
  if (!res.ok) return res;
  await signOut();
  redirect("/login?deleted=1");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { submitTotpCode } from "@/server/admin/access";
import { adminActor, adminEmails, moderationDeps } from "@/server/admin/guard";
import { approveListing, banHost, createReport, hideListing, rejectListing, restoreListing, unbanHost } from "@/server/admin/moderation";
import { refundPayment } from "@/server/admin/payments";
import { adminEditListing, saveCategory, saveRegionRules } from "@/server/admin/settings";
import { safeNextPath } from "@/server/auth/magic-link";
import { currentUser, requestMeta } from "@/server/auth/session";
import { isRegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { getProvider } from "@/server/payments";
import { getDefaultTenantId } from "@/server/tenant";

export type AdminFormState = { ok: boolean; message: string } | null;

const DENIED: AdminFormState = { ok: false, message: "Your admin session expired. Reload the page and enter a 2FA code." };
const s = (form: FormData, k: string) => String(form.get(k) ?? "");

function done(res: { ok: boolean; message: string }): AdminFormState {
  if (res.ok) revalidatePath("/admin", "layout");
  return { ok: res.ok, message: res.message };
}

// --- 2FA ------------------------------------------------------------------------

export async function verifyTotpAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Please log in again." };
  const setup = form.get("setup") === "1";
  const r = await submitTotpCode(getDb(), user, s(form, "code"), { key: env().TOTP_ENCRYPTION_KEY, adminEmails: adminEmails(), setup });
  if (!r.ok) {
    const msg = {
      invalid: "That code didn't match. Check your phone's clock and try the newest code.",
      locked: "Too many wrong codes. Wait 10 minutes and try again.",
      not_admin: "This account isn't an admin.",
      not_set_up: "2FA isn't set up for this account yet.",
    }[r.reason];
    return { ok: false, message: msg };
  }
  const next = safeNextPath(s(form, "next"));
  redirect(next.startsWith("/admin") ? next : "/admin");
}

// --- public: report a listing ------------------------------------------------------

export async function reportListingAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const { ipHash } = await requestMeta();
  const r = await createReport(getDb(), { slug: s(form, "slug"), reason: s(form, "reason"), details: s(form, "details") }, { ipHash });
  return r.ok ? { ok: true, message: "Thanks — a moderator will look at it." } : { ok: false, message: r.message };
}

// --- moderation -------------------------------------------------------------------

export async function moderateAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  const deps = moderationDeps();
  const id = s(form, "listingId");
  const reason = s(form, "reason");
  switch (s(form, "op")) {
    case "approve":
      return done(await approveListing(deps, admin.email, id));
    case "hide":
      return done(await hideListing(deps, admin.email, id, reason));
    case "restore":
      return done(await restoreListing(deps, admin.email, id));
    case "reject":
      return done(await rejectListing(deps, admin.email, id, reason, { refund: form.get("refund") === "on" }));
    default:
      return { ok: false, message: "Unknown action." };
  }
}

export async function banHostAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  if (form.get("op") === "unban") return done(await unbanHost(getDb(), admin.email, s(form, "host")));
  return done(await banHost(moderationDeps(), admin.email, s(form, "host"), s(form, "reason")));
}

// --- payments -----------------------------------------------------------------------

export async function refundAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  return done(await refundPayment({ db: getDb(), provider: getProvider() }, admin.email, s(form, "paymentId"), s(form, "reason")));
}

// --- settings / listings ---------------------------------------------------------------

export async function saveRulesAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  const region = s(form, "region");
  if (!isRegionCode(region)) return { ok: false, message: "Unknown region." };
  return done(
    await saveRegionRules(getDb(), admin.email, region, {
      minBidUnits: s(form, "minBidUnits"),
      raiseStepUnits: s(form, "raiseStepUnits"),
      takeFirstAbsUnits: s(form, "takeFirstAbsUnits"),
      takeFirstPct: Number(s(form, "takeFirstPctPercent")) / 100,
      maxBidUnits: s(form, "maxBidUnits"),
    }),
  );
}

export async function saveCategoryAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  const db = getDb();
  return done(await saveCategory(db, admin.email, await getDefaultTenantId(db), { slug: s(form, "slug"), name: s(form, "name"), emoji: s(form, "emoji"), sort: s(form, "sort") }));
}

export async function adminEditListingAction(_prev: AdminFormState, form: FormData): Promise<AdminFormState> {
  const admin = await adminActor();
  if (!admin) return DENIED;
  return done(
    await adminEditListing(getDb(), admin.email, {
      listingId: s(form, "listingId"),
      title: s(form, "title"),
      tagline: s(form, "tagline"),
      description: s(form, "description"),
      logoUrl: s(form, "logoUrl"),
      categorySlug: s(form, "categorySlug"),
      city: s(form, "city"),
    }),
  );
}

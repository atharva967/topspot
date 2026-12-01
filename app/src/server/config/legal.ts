/**
 * Who operates TopSpot, for the legal pages (prd F-30). Values come from the environment; in development the
 * pages show clearly marked placeholders, and production refuses to start until they are set (env.ts).
 */
import { env } from "../env";

/** Bump when the text of Terms / Privacy / Refunds / Rules changes materially. */
export const LEGAL_UPDATED = "1 December 2026";

export interface LegalInfo {
  brand: "TopSpot";
  company: string;
  address: string;
  email: string;
  grievanceOfficer: string;
  jurisdiction: string;
  /** Settings still missing (shown as a notice on the legal pages outside production). */
  missing: string[];
}

export function legalInfo(): LegalInfo {
  const e = env();
  const missing: string[] = [];
  const val = (v: string | undefined, key: string, placeholder: string) => {
    if (v) return v;
    missing.push(key);
    return placeholder;
  };
  return {
    brand: "TopSpot",
    company: val(e.LEGAL_COMPANY_NAME, "LEGAL_COMPANY_NAME", "[Company legal name]"),
    address: val(e.LEGAL_ADDRESS, "LEGAL_ADDRESS", "[Registered address]"),
    email: val(e.CONTACT_EMAIL, "CONTACT_EMAIL", "[support email]"),
    grievanceOfficer: val(e.GRIEVANCE_OFFICER_NAME, "GRIEVANCE_OFFICER_NAME", "[Grievance Officer name]"),
    jurisdiction: e.LEGAL_JURISDICTION ?? "Bengaluru, Karnataka, India",
    missing,
  };
}

export { LEGAL_PAGES } from "@/lib/legal-pages";

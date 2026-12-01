/** Cookie consent (prd F-30: "cookie consent with reject all"). Shared by the banner, the footer link and proxy.ts. */
export const CONSENT_COOKIE = "ts_consent";
export const REGION_COOKIE = "ts_region";
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 365;

export type Consent = "all" | "essential";

export function parseConsent(value: string | undefined | null): Consent | null {
  return value === "all" || value === "essential" ? value : null;
}

/** Preference cookies (remembering India/Global) are set only after "Accept all". */
export function mayRememberRegion(consent: string | undefined | null): boolean {
  return parseConsent(consent) === "all";
}

/** Fired by the footer's "Cookie settings" link to reopen the banner. */
export const OPEN_CONSENT_EVENT = "topspot:cookie-settings";

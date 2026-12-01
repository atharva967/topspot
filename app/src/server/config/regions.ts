/**
 * Region + pricing rules. Source: techspec.md §3.
 * These are the defaults; at runtime they are seeded into `region_settings`
 * so an admin can change them without a deploy.
 *
 * All bids are WHOLE units (dollars / rupees). Storage is minor units (cents / paise).
 */

export const REGION_CODES = ["global", "in"] as const;
export type RegionCode = (typeof REGION_CODES)[number];

export type CurrencyCode = "USD" | "INR";

export interface RegionRules {
  code: RegionCode;
  name: string;
  path: `/${string}`;
  currency: CurrencyCode;
  /** Intl locale used for money/number formatting. */
  locale: string;
  /** Minor units per whole unit (100 for both USD and INR). */
  minorPerUnit: number;
  /** IANA timezone that defines "Today". */
  timezone: string;
  /** Minimum total for a new listing on this region. */
  minBidUnits: number;
  /** Minimum amount a raise must add. */
  raiseStepUnits: number;
  /** Taking #1 costs at least current #1 + takeFirstAbsUnits ... */
  takeFirstAbsUnits: number;
  /** ... or current #1 × (1 + takeFirstPct), whichever is larger. */
  takeFirstPct: number;
  /** Largest total a listing may reach in one region. */
  maxBidUnits: number;
  /** Quick-pick chips shown next to the amount stepper. */
  quickAddUnits: readonly number[];
  /** City boards (India only). */
  cities: readonly CitySlug[];
}

export const INDIA_CITIES = [
  "bengaluru",
  "mumbai",
  "delhi-ncr",
  "pune",
  "hyderabad",
  "chennai",
  "jaipur",
  "ahmedabad",
  "kolkata",
  "other",
] as const;
export type CitySlug = (typeof INDIA_CITIES)[number];

export const CITY_NAMES: Record<CitySlug, string> = {
  bengaluru: "Bengaluru",
  mumbai: "Mumbai",
  "delhi-ncr": "Delhi NCR",
  pune: "Pune",
  hyderabad: "Hyderabad",
  chennai: "Chennai",
  jaipur: "Jaipur",
  ahmedabad: "Ahmedabad",
  kolkata: "Kolkata",
  other: "Other cities",
};

export const REGIONS: Record<RegionCode, RegionRules> = {
  global: {
    code: "global",
    name: "Global",
    path: "/global",
    currency: "USD",
    locale: "en-US",
    minorPerUnit: 100,
    timezone: "UTC",
    minBidUnits: 5,
    raiseStepUnits: 1,
    takeFirstAbsUnits: 5,
    takeFirstPct: 0.05,
    maxBidUnits: 999_999,
    quickAddUnits: [5, 25, 100],
    cities: [],
  },
  in: {
    code: "in",
    name: "India",
    path: "/in",
    currency: "INR",
    locale: "en-IN",
    minorPerUnit: 100,
    timezone: "Asia/Kolkata",
    minBidUnits: 199,
    raiseStepUnits: 50,
    takeFirstAbsUnits: 200,
    takeFirstPct: 0.05,
    maxBidUnits: 9_999_999,
    quickAddUnits: [100, 500, 2000],
    cities: INDIA_CITIES,
  },
};

export function isRegionCode(value: unknown): value is RegionCode {
  return typeof value === "string" && (REGION_CODES as readonly string[]).includes(value);
}

export function getRegion(code: RegionCode): RegionRules {
  return REGIONS[code];
}

/** Country code from the edge (e.g. `x-vercel-ip-country`) → default region. */
export function regionForCountry(country: string | null | undefined): RegionCode {
  return country?.toUpperCase() === "IN" ? "in" : "global";
}

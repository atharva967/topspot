/** Client-safe display helpers. */
import { REGIONS, type RegionCode } from "@/server/config/regions";
import { formatPrecise, formatUnits } from "@/server/money";

export function money(units: number, region: RegionCode, compact = false): string {
  return formatUnits(units, REGIONS[region], { compact });
}

/** Cost per click: paise/cents matter below 100, whole units above. */
export function cpc(units: number, region: RegionCode): string {
  return units < 100 ? formatPrecise(units, REGIONS[region]) : formatUnits(Math.round(units), REGIONS[region]);
}

export function compactCount(n: number): string {
  return n < 1000 ? String(n) : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function currencySymbol(region: RegionCode): string {
  return REGIONS[region].currency === "INR" ? "₹" : "$";
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function duration(fromIso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

"use client";

import Link from "next/link";
import { Cookie } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CONSENT_COOKIE, CONSENT_MAX_AGE, OPEN_CONSENT_EVENT, parseConsent, REGION_COOKIE, type Consent } from "@/lib/consent";

function readConsent(): Consent | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=([^;]*)`));
  return parseConsent(m?.[1]);
}

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/**
 * Bottom-corner cookie notice. Shown until the visitor picks "Accept all" or "Reject all" (equal weight —
 * rejecting is as easy as accepting). We only have one optional cookie: remembering India vs Global.
 */
export function CookieNotice() {
  // Server render + first client render: nothing (no hydration mismatch); then the real cookie.
  const consent = useSyncExternalStore(subscribe, readConsent, () => "unknown" as const);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const choose = (value: Consent) => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=${CONSENT_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
    if (value === "essential") document.cookie = `${REGION_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
    setReopened(false);
    listeners.forEach((fn) => fn());
  };

  if (consent === "unknown" || (consent !== null && !reopened)) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie choices"
      className="fixed inset-x-3 bottom-3 z-[55] rounded-2xl border border-line bg-elev/95 p-4 text-sm shadow-[0_20px_60px_-20px_rgba(0,0,0,0.45)] backdrop-blur sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Cookie className="size-4 text-accent" /> Cookies
      </p>
      <p className="mt-1 text-muted">
        We only use essential cookies (login, this choice). With your OK we also remember whether you use the India or Global board. No tracking or ads.{" "}
        <Link href="/privacy#cookies" className="underline underline-offset-2">
          Details
        </Link>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => choose("essential")} className="rounded-xl border border-line px-3 py-2 font-semibold hover:border-line-strong">
          Reject all
        </button>
        <button type="button" onClick={() => choose("all")} className="rounded-xl bg-fg px-3 py-2 font-semibold text-bg hover:opacity-90">
          Accept all
        </button>
      </div>
      {consent && <p className="mt-2 text-xs text-faint">Current choice: {consent === "all" ? "accepted" : "essential only"}</p>}
    </div>
  );
}

/** Footer link that reopens the notice. */
export function CookieSettingsLink({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}

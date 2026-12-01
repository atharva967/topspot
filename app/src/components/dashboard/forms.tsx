"use client";

import { Check, Download, Loader2 } from "lucide-react";
import { useActionState, useState } from "react";
import { deleteAccountAction, saveAlertsAction, saveListingAction, type DeleteAccountState, type FormResult } from "@/app/actions/dashboard";
import { CITY_NAMES, INDIA_CITIES } from "@/server/config/regions";

const field =
  "w-full rounded-xl border border-line bg-bg px-3 py-2.5 outline-none transition focus:border-accent focus:ring-4 focus:ring-[var(--accent-glow)]";

function Status({ state, pending }: { state: FormResult; pending: boolean }) {
  if (pending) return <Loader2 className="size-4 animate-spin text-muted" />;
  if (!state) return null;
  return state.ok ? (
    <span className="inline-flex items-center gap-1 text-sm text-up">
      <Check className="size-4" /> {state.message}
    </span>
  ) : (
    <span className="text-sm text-down">{state.message}</span>
  );
}

export function EditListingForm({
  listing,
  categories,
  showCity,
}: {
  listing: { id: string; title: string; tagline: string | null; description: string | null; logoUrl: string | null; categorySlug: string | null; city: string | null };
  categories: { slug: string; name: string; emoji: string }[];
  showCity: boolean;
}) {
  const [state, action, pending] = useActionState<FormResult, FormData>(saveListingAction, null);
  // Controlled fields: React resets uncontrolled ones to their (stale) defaults after every action.
  const [f, setF] = useState({
    title: listing.title,
    tagline: listing.tagline ?? "",
    description: listing.description ?? "",
    logoUrl: listing.logoUrl ?? "",
    categorySlug: listing.categorySlug ?? "other",
    city: listing.city ?? "",
  });
  const bind = (name: keyof typeof f) => ({
    name,
    value: f[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((v) => ({ ...v, [name]: e.target.value })),
  });
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="listingId" value={listing.id} />
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Title</span>
        <input {...bind("title")} maxLength={90} required className={field} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Tagline (shown on the board)</span>
        <input {...bind("tagline")} maxLength={160} className={field} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Description (listing page)</span>
        <textarea {...bind("description")} maxLength={500} rows={3} className={field} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Logo URL (https, square works best)</span>
        <input {...bind("logoUrl")} placeholder="https://…/logo.png" className={field} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Category</span>
          <select {...bind("categorySlug")} className={field}>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
        </label>
        {showCity && (
          <label className="grid gap-1 text-sm">
            <span className="text-muted">City (India boards)</span>
            <select {...bind("city")} className={field}>
              <option value="">No city</option>
              {INDIA_CITIES.map((c) => (
                <option key={c} value={c}>
                  {CITY_NAMES[c]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-xl bg-fg px-5 py-2.5 font-semibold text-bg disabled:opacity-60">
          Save changes
        </button>
        <Status state={state} pending={pending} />
      </div>
      <p className="text-xs text-faint">Ranks and money can&apos;t be edited. Changes are checked against our content rules.</p>
    </form>
  );
}

export function AlertSettingsForm({
  listingId,
  rules,
  muted,
}: {
  listingId: string;
  rules: { lostFirst: boolean; todayCrownLost: boolean; leftTop: number | null };
  muted: "none" | "paused" | "off";
}) {
  const [state, action, pending] = useActionState<FormResult, FormData>(saveAlertsAction, null);
  const box = "size-4 accent-[var(--accent)]";
  const [lostFirst, setLostFirst] = useState(rules.lostFirst);
  const [todayCrownLost, setTodayCrownLost] = useState(rules.todayCrownLost);
  const [leftTop, setLeftTop] = useState(String(rules.leftTop ?? 0));
  const [pause, setPause] = useState(muted === "off" ? "off" : muted === "paused" ? "24h" : "none");
  return (
    <form action={action} className="grid gap-3 text-sm">
      <input type="hidden" name="listingId" value={listingId} />
      <label className="flex items-center gap-2.5">
        <input type="checkbox" name="lostFirst" checked={lostFirst} onChange={(e) => setLostFirst(e.target.checked)} className={box} /> Someone takes #1 from me (any all-time board)
      </label>
      <label className="flex items-center gap-2.5">
        <input type="checkbox" name="todayCrownLost" checked={todayCrownLost} onChange={(e) => setTodayCrownLost(e.target.checked)} className={box} /> I lose today&apos;s #1
      </label>
      <label className="flex flex-wrap items-center gap-2.5">
        I drop out of the
        <select name="leftTop" value={leftTop} onChange={(e) => setLeftTop(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1">
          <option value="3">top 3</option>
          <option value="10">top 10</option>
          <option value="0">— don&apos;t tell me</option>
        </select>
      </label>
      <label className="flex flex-wrap items-center gap-2.5">
        Status
        <select name="pause" value={pause} onChange={(e) => setPause(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1">
          <option value="none">On</option>
          <option value="24h">Pause for 24 hours</option>
          <option value="off">Off</option>
        </select>
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-xl border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent disabled:opacity-60">
          Save alert settings
        </button>
        <Status state={state} pending={pending} />
      </div>
    </form>
  );
}

/** "Your data": download everything (JSON) or delete the account (DPDP / GDPR). */
export function DataRights() {
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, null);
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/account/export" download className="inline-flex items-center gap-1.5 rounded-xl border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent">
          <Download className="size-4" /> Download my data
        </a>
        <span className="text-muted">A JSON file with your account, listings, payments, alerts and emails we sent you.</span>
      </div>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="w-fit text-down underline underline-offset-2">
          Delete my account…
        </button>
      ) : (
        <form action={action} className="grid gap-2 rounded-2xl border border-down/30 bg-down/5 p-4">
          <p className="font-semibold text-down">Delete your account?</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>Removes your login, outbid alerts and our copies of emails to you. You&apos;ll be logged out.</li>
            <li>Payment records stay (tax law requires it) and your listings stay on the boards — ask us via Contact to remove a listing.</li>
            <li>Paying or logging in again later creates a new account.</li>
          </ul>
          <label className="mt-1 grid gap-1">
            <span className="text-muted">
              Type <b className="text-fg">DELETE</b> to confirm
            </span>
            <input name="confirm" autoComplete="off" className="w-48 rounded-xl border border-line bg-bg px-3 py-2 uppercase" />
          </label>
          <div className="flex items-center gap-3">
            <button disabled={pending} className="rounded-xl bg-down px-4 py-2 font-semibold text-white disabled:opacity-60">
              {pending ? "Deleting…" : "Delete my account"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-muted hover:text-fg">
              Cancel
            </button>
            {state && !state.ok && <span className="text-down">{state.message}</span>}
          </div>
        </form>
      )}
    </div>
  );
}

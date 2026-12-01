"use client";

import { Flag, Loader2 } from "lucide-react";
import { useActionState, useState } from "react";
import { reportListingAction } from "@/app/actions/admin";

const REASONS: [string, string][] = [
  ["scam", "Scam or fraud"],
  ["malware", "Malware or phishing"],
  ["adult", "Adult or violent content"],
  ["hate", "Hate or harassment"],
  ["misleading", "Misleading or impersonation"],
  ["broken", "Link is broken or parked"],
  ["other", "Something else"],
];

/** prd F-28: report button on every listing. Goes to the admin moderation queue. */
export function ReportButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportListingAction, null);

  if (state?.ok) return <p className="text-sm text-up">{state.message}</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-down">
        <Flag className="size-3.5" /> Report this listing
      </button>
    );
  return (
    <form action={action} className="grid gap-3 rounded-2xl border border-line bg-elev p-4 text-sm">
      <input type="hidden" name="slug" value={slug} />
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 font-semibold">What&apos;s wrong?</legend>
        {REASONS.map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input type="radio" name="reason" value={value} required className="accent-[var(--accent)]" /> {label}
          </label>
        ))}
      </fieldset>
      <textarea name="details" maxLength={500} rows={2} placeholder="Details (optional)" className="rounded-lg border border-line bg-bg px-3 py-2 outline-none focus:border-accent" />
      <div className="flex items-center gap-3">
        <button disabled={pending} className="inline-flex items-center gap-1.5 rounded-lg bg-fg px-3 py-1.5 font-semibold text-bg disabled:opacity-60">
          {pending && <Loader2 className="size-3.5 animate-spin" />} Send report
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-muted hover:text-fg">
          Cancel
        </button>
        {state && !state.ok && <span className="text-down">{state.message}</span>}
      </div>
    </form>
  );
}

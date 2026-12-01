"use client";

import { Check, Loader2 } from "lucide-react";
import { useActionState } from "react";
import {
  adminEditListingAction,
  banHostAction,
  moderateAction,
  refundAction,
  saveCategoryAction,
  saveRulesAction,
  verifyTotpAction,
  type AdminFormState,
} from "@/app/actions/admin";
import { cn } from "@/lib/cn";

export const field = "rounded-lg border border-line bg-bg px-2.5 py-1.5 text-base sm:text-sm outline-none focus:border-accent focus:ring-2 focus:ring-[var(--accent-glow)]";
const btn = "inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50";
export const btnStyles = {
  primary: `${btn} bg-fg text-bg hover:opacity-90`,
  ghost: `${btn} border border-line hover:border-line-strong`,
  danger: `${btn} border border-down/40 text-down hover:bg-down/10`,
  ok: `${btn} border border-up/40 text-up hover:bg-up/10`,
};

export function Result({ state, pending }: { state: AdminFormState; pending: boolean }) {
  if (pending) return <Loader2 className="size-4 animate-spin text-muted" />;
  if (!state) return null;
  return (
    <span role="status" className={cn("inline-flex items-center gap-1 text-sm", state.ok ? "text-up" : "text-down")}>
      {state.ok && <Check className="size-4" />}
      {state.message}
    </span>
  );
}

export function TotpForm({ setup, next }: { setup: boolean; next?: string }) {
  const [state, action, pending] = useActionState(verifyTotpAction, null);
  return (
    <form action={action} className="mt-5 grid gap-3">
      <input type="hidden" name="setup" value={setup ? "1" : "0"} />
      <input type="hidden" name="next" value={next ?? "/admin"} />
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
        placeholder="123 456"
        aria-label="6-digit code"
        className="h-14 rounded-xl border border-line bg-elev text-center font-mono text-2xl tracking-[0.4em] outline-none focus:border-accent"
      />
      <button disabled={pending} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-fg font-semibold text-bg disabled:opacity-60">
        {pending && <Loader2 className="size-4 animate-spin" />}
        {setup ? "Turn on 2FA" : "Verify"}
      </button>
      {state && !state.ok && <p className="text-sm text-down">{state.message}</p>}
    </form>
  );
}

/** Approve / hide / restore / reject (+ refund) for one listing. */
export function ModerationForm({ listingId, status }: { listingId: string; status: string }) {
  const [state, action, pending] = useActionState(moderateAction, null);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="listingId" value={listingId} />
      <input name="reason" placeholder="Reason (emailed to the owner for hide / remove)" maxLength={300} className={field} />
      <div className="flex flex-wrap items-center gap-2">
        {status === "live" && (
          <>
            <button name="op" value="approve" disabled={pending} className={btnStyles.ok}>
              Approve
            </button>
            <button name="op" value="hide" disabled={pending} className={btnStyles.ghost}>
              Hide
            </button>
          </>
        )}
        {status === "hidden" && (
          <button name="op" value="restore" disabled={pending} className={btnStyles.ok}>
            Restore
          </button>
        )}
        {status !== "rejected" && (
          <>
            <button name="op" value="reject" disabled={pending} className={btnStyles.danger}>
              Remove
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted" title="prd F-31: full refund when the listing didn't break the rules">
              <input type="checkbox" name="refund" className="accent-[var(--accent)]" /> refund all payments
            </label>
          </>
        )}
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}

export function BanHostForm({ defaultHost = "" }: { defaultHost?: string }) {
  const [state, action, pending] = useActionState(banHostAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="host" defaultValue={defaultHost} placeholder="scam-site.com" required className={cn(field, "w-48")} />
      <input name="reason" placeholder="Why (kept in the audit log)" className={cn(field, "min-w-48 flex-1")} />
      <button name="op" value="ban" disabled={pending} className={btnStyles.danger}>
        Ban domain
      </button>
      <Result state={state} pending={pending} />
    </form>
  );
}

export function UnbanButton({ host }: { host: string }) {
  const [state, action, pending] = useActionState(banHostAction, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="host" value={host} />
      <button name="op" value="unban" disabled={pending} className={btnStyles.ghost}>
        Unban
      </button>
      <Result state={state} pending={pending} />
    </form>
  );
}

export function RefundForm({ paymentId }: { paymentId: string }) {
  const [state, action, pending] = useActionState(refundAction, null);
  if (state?.ok) return <Result state={state} pending={false} />;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="paymentId" value={paymentId} />
      <input name="reason" required minLength={3} placeholder="Refund reason" className={cn(field, "w-44")} />
      <button disabled={pending} className={btnStyles.danger}>
        Refund
      </button>
      <Result state={state} pending={pending} />
    </form>
  );
}

export function RulesForm(p: {
  region: string;
  name: string;
  symbol: string;
  rules: { minBidUnits: number; raiseStepUnits: number; takeFirstAbsUnits: number; takeFirstPct: number; maxBidUnits: number };
}) {
  const [state, action, pending] = useActionState(saveRulesAction, null);
  const row = (name: string, label: string, value: number, hint: string, step = 1) => (
    <label className="grid gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <input name={name} type="number" min={0} step={step} defaultValue={value} required className={field} />
      <span className="text-xs text-faint">{hint}</span>
    </label>
  );
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="region" value={p.region} />
      <div className="grid gap-3 sm:grid-cols-2">
        {row("minBidUnits", `Minimum listing (${p.symbol})`, p.rules.minBidUnits, "Smallest total a new listing can pay.")}
        {row("raiseStepUnits", `Minimum raise (${p.symbol})`, p.rules.raiseStepUnits, "Smallest top-up for an existing listing.")}
        {row("takeFirstAbsUnits", `Take #1: at least +${p.symbol}`, p.rules.takeFirstAbsUnits, "Over the current #1's total…")}
        {row("takeFirstPctPercent", "…or at least +%", Math.round(p.rules.takeFirstPct * 1000) / 10, "…whichever is more.", 0.1)}
        {row("maxBidUnits", `Maximum total (${p.symbol})`, p.rules.maxBidUnits, "Safety cap per listing.")}
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnStyles.primary}>
          Save {p.name} rules
        </button>
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}

export function CategoryForm({ category }: { category?: { slug: string; name: string; emoji: string; sort: number } }) {
  const [state, action, pending] = useActionState(saveCategoryAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {category ? (
        <input type="hidden" name="slug" value={category.slug} />
      ) : (
        <input name="slug" placeholder="slug (url)" required pattern="[a-z0-9][a-z0-9-]{1,39}" className={cn(field, "w-36")} />
      )}
      <input name="emoji" defaultValue={category?.emoji} placeholder="🙂" maxLength={8} aria-label="Emoji" className={cn(field, "w-14 text-center")} />
      <input name="name" defaultValue={category?.name} placeholder="Name" required className={cn(field, "w-48")} />
      <input name="sort" type="number" defaultValue={category?.sort ?? 100} aria-label="Order" className={cn(field, "w-20")} />
      <button disabled={pending} className={category ? btnStyles.ghost : btnStyles.primary}>
        {category ? "Save" : "Add category"}
      </button>
      <Result state={state} pending={pending} />
    </form>
  );
}

export function AdminListingEditForm({
  listing,
  categories,
}: {
  listing: { id: string; title: string; tagline: string | null; categorySlug: string | null; city: string | null };
  categories: { slug: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(adminEditListingAction, null);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="listingId" value={listing.id} />
      <input type="hidden" name="city" value={listing.city ?? ""} />
      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
        <input name="title" defaultValue={listing.title} required maxLength={90} aria-label="Title" className={field} />
        <input name="tagline" defaultValue={listing.tagline ?? ""} maxLength={160} aria-label="Tagline" placeholder="Tagline" className={field} />
        <select name="categorySlug" defaultValue={listing.categorySlug ?? "other"} aria-label="Category" className={field}>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btnStyles.ghost}>
          Save text
        </button>
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}

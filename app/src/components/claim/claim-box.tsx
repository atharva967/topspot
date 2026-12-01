"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Loader2, Lock, Minus, Plus, ShieldCheck } from "lucide-react";
import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { startClaimAction, type ClaimFormState } from "@/app/actions/claim";
import { CITY_NAMES, INDIA_CITIES, REGIONS, type RegionCode } from "@/server/config/regions";
import type { RuleOverrides } from "@/server/config/region-rules";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { ListingLogo } from "@/components/ui/logo";
import { useLiveBoardOptional } from "@/components/board/live-board-context";
import type { CategoryChip } from "@/components/board/board-tabs";
import { currencySymbol, money } from "@/lib/format";
import { cn } from "@/lib/cn";

interface Resolve {
  ok: boolean;
  message?: string;
  display?: string;
  shortLink?: boolean;
  existing?: { slug: string; title: string; tagline: string | null; logoUrl: string | null; available: boolean; totals: Record<string, number> };
  preview?: { title: string; tagline: string | null; logoUrl: string | null };
}

interface Preview {
  currentTotalUnits: number;
  check: { ok: boolean; kind?: "new" | "raise"; chargeUnits?: number; code?: string; minTotalUnits?: number; maxTotalUnits?: number };
  boards: { boardKey: string; window: "all" | "today"; scope: string; rankAfter: number | null; totalToTakeFirstUnits: number }[];
}

const field =
  "h-12 w-full rounded-xl border border-line bg-elev px-4 text-base outline-none transition placeholder:text-faint focus:border-accent focus:ring-4 focus:ring-[var(--accent-glow)]";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function boardLabel(key: string, categories: CategoryChip[]): string {
  const p = key.split(":");
  const when = key.includes(":today:") ? "today" : "all-time";
  if (p[1] === "cat") return `in ${categories.find((c) => c.slug === p[2])?.name ?? p[2]}${when === "today" ? " today" : ""}`;
  if (p[1] === "city") return `in ${CITY_NAMES[p[2] as keyof typeof CITY_NAMES] ?? p[2]}${when === "today" ? " today" : ""}`;
  return when;
}

export function ClaimBox({
  region,
  categories,
  defaultCategory,
  defaultCity,
  fallbackTakeFirst,
  initial,
  rules: liveRules,
}: {
  region: RegionCode;
  categories: CategoryChip[];
  defaultCategory?: string;
  defaultCity?: string;
  fallbackTakeFirst: number;
  /** Current admin-set money rules (min bid, raise step…); defaults from code when absent. */
  rules?: RuleOverrides;
  /** Prefill (retake links): listing locked, amount set, signed token passed through to checkout. */
  initial?: { input: string; amountUnits: number; lockInput?: boolean; retakeToken?: string; email?: string; focusBoardKey?: string };
}) {
  const rules = { ...REGIONS[region], ...liveRules };
  const live = useLiveBoardOptional();
  const takeFirst = live?.view.stats.takeFirstUnits ?? fallbackTakeFirst;

  const [input, setInput] = useState(initial?.input ?? "");
  const [amount, setAmount] = useState(initial?.amountUnits ?? takeFirst);
  const [touched, setTouched] = useState(!!initial);
  const [category, setCategory] = useState(defaultCategory ?? "");
  const [city, setCity] = useState(defaultCity ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [terms, setTerms] = useState(false);
  const [open, setOpen] = useState(!!initial);
  const [resolved, setResolved] = useState<Resolve | null>(null);
  const [resolving, setResolving] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, action, pending] = useActionState<ClaimFormState, FormData>(startClaimAction, null);
  const rootRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow the live "take #1" price until the user picks their own amount.
  const shownAmount = touched ? amount : takeFirst;
  const setAmountTouched = useCallback((n: number) => {
    setTouched(true);
    setAmount(Math.max(1, Math.min(rules.maxBidUnits, Math.round(n || 0))));
  }, [rules.maxBidUnits]);

  // "Take #N for ₹X" buttons anywhere on the page + ?amount=&input= deep links.
  useEffect(() => {
    const onClaim = (e: Event) => {
      const amt = (e as CustomEvent<{ amountUnits: number }>).detail?.amountUnits;
      if (amt) setAmountTouched(amt);
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 450);
    };
    window.addEventListener("topspot:claim", onClaim);
    const q = new URLSearchParams(window.location.search);
    const qa = Number(q.get("amount"));
    const qi = q.get("input");
    if (qa > 0 || qi) {
      queueMicrotask(() => {
        if (qa > 0) setAmountTouched(qa);
        if (qi) setInput(qi);
      });
    }
    return () => window.removeEventListener("topspot:claim", onClaim);
  }, [setAmountTouched]);

  const dInput = useDebounced(input.trim(), 500);
  const dAmount = useDebounced(shownAmount, 200);

  // Link preview (logo/title), or the existing listing.
  useEffect(() => {
    if (!dInput) {
      queueMicrotask(() => setResolved(null));
      return;
    }
    const ctrl = new AbortController();
    queueMicrotask(() => setResolving(true));
    fetch(`/api/resolve?input=${encodeURIComponent(dInput)}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((j: Resolve) => setResolved(j))
      .catch(() => {})
      .finally(() => setResolving(false));
    return () => ctrl.abort();
  }, [dInput]);

  // Live rank preview.
  useEffect(() => {
    const ctrl = new AbortController();
    const q = new URLSearchParams({ region, amount: String(dAmount || 1) });
    if (dInput) q.set("input", dInput);
    if (category) q.set("category", category);
    if (city && region === "in") q.set("city", city);
    fetch(`/api/claim-preview?${q}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Preview | null) => j && setPreview(j))
      .catch(() => {});
    return () => ctrl.abort();
  }, [region, dAmount, dInput, category, city, live?.view.generatedAt]);

  // Headline follows the board being viewed (today / category / city), else all-time.
  const viewedKey = initial?.focusBoardKey ?? live?.boardKey ?? `${region}:all`;
  const viewedRank =
    preview?.boards.find((b) => b.boardKey === viewedKey)?.rankAfter ?? preview?.boards.find((b) => b.boardKey === `${region}:all`)?.rankAfter ?? null;
  const headlineRank = preview?.check.ok && viewedRank ? viewedRank : 1;
  const existingTotal = resolved?.existing?.totals?.[region] ?? 0;
  const charge = preview?.check.ok ? preview.check.chargeUnits ?? shownAmount : null;
  const fmt = useCallback((n: number) => money(n, region), [region]);

  const checkMsg = useMemo(() => {
    const c = preview?.check;
    if (!c || c.ok) return null;
    if (c.code === "BELOW_MIN") return `Minimum for a new listing is ${fmt(c.minTotalUnits!)}.`;
    if (c.code === "RAISE_TOO_SMALL") return `You're already at ${fmt(preview!.currentTotalUnits)} — new total must be at least ${fmt(c.minTotalUnits!)}.`;
    if (c.code === "ABOVE_MAX") return `Maximum is ${fmt(c.maxTotalUnits!)}.`;
    return "Enter a whole amount.";
  }, [preview, fmt]);

  const canOpen = input.trim().length > 2 && resolved?.ok !== false && !!preview?.check.ok;
  const needsCategory = !resolved?.existing;
  const canPay = canOpen && email.includes("@") && terms && (!needsCategory || !!category) && !pending;
  const displayTitle = resolved?.existing?.title ?? resolved?.preview?.title ?? resolved?.display;
  const displayLogo = resolved?.existing?.logoUrl ?? resolved?.preview?.logoUrl ?? null;

  return (
    <section id="claim" ref={rootRef} className="scroll-mt-24" data-region={region}>
      <h1 className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center font-display text-4xl font-extrabold tracking-tight sm:text-6xl">
        <span>
          Take{" "}
          <motion.span key={headlineRank} initial={headlineRank === 1 ? false : { y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="inline-block">
            #{headlineRank}
          </motion.span>{" "}
          for
        </span>
        <span className="inline-flex items-center gap-1 rounded-2xl border border-line bg-elev py-1 pr-1 pl-1 shadow-sm sm:gap-2">
          <button
            type="button"
            aria-label="Decrease amount"
            onClick={() => setAmountTouched(shownAmount - rules.raiseStepUnits)}
            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-sunken hover:text-fg sm:size-11"
          >
            <Minus className="size-5" />
          </button>
          <label className="flex items-baseline">
            <span className="text-gradient">{currencySymbol(region)}</span>
            <input
              aria-label={`Amount in ${rules.currency}`}
              inputMode="numeric"
              value={shownAmount.toLocaleString(rules.locale)}
              onChange={(e) => setAmountTouched(Number(e.target.value.replace(/[^\d]/g, "")))}
              className="tabular bg-transparent text-gradient outline-none"
              style={{ width: `${Math.max(3, shownAmount.toLocaleString(rules.locale).length) * 0.62 + 0.3}em` }}
            />
          </label>
          <button
            type="button"
            aria-label="Increase amount"
            onClick={() => setAmountTouched(shownAmount + rules.raiseStepUnits)}
            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-sunken hover:text-fg sm:size-11"
          >
            <Plus className="size-5" />
          </button>
        </span>
      </h1>

      <div className="mx-auto mt-6 flex max-w-3xl flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
            {resolving ? (
              <Loader2 className="size-6 animate-spin text-faint" />
            ) : displayTitle ? (
              <ListingLogo src={displayLogo} name={displayTitle} size={26} className="rounded-md p-0.5" />
            ) : (
              <span className="grid size-6 place-items-center rounded-md bg-sunken text-xs text-faint">🔗</span>
            )}
          </span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => !initial?.lockInput && setInput(e.target.value)}
            readOnly={initial?.lockInput}
            onKeyDown={(e) => e.key === "Enter" && canOpen && (e.preventDefault(), setOpen(true))}
            placeholder="Your website, app link or @handle"
            aria-label="Your website, app link or @handle"
            className={cn(field, "pl-12")}
            autoComplete="url"
          />
        </div>
        {!resolved?.existing && (
          <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className={cn(field, "sm:w-52", !category && "text-faint")}>
            <option value="">Choose a category</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={!canOpen}
          onClick={() => setOpen(true)}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-accent-2 px-6 font-semibold text-accent-fg shadow-[0_10px_30px_-10px_var(--accent-glow)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Claim rank <ArrowRight className="size-4" />
        </button>
      </div>

      <div className="mx-auto mt-3 flex max-w-3xl flex-wrap items-center justify-center gap-2 text-sm">
        {rules.quickAddUnits.map((q) => (
          <button key={q} type="button" onClick={() => setAmountTouched(shownAmount + q)} className="rounded-full border border-line px-3 py-1 text-muted transition hover:border-accent hover:text-accent">
            +{fmt(q)}
          </button>
        ))}
        <button type="button" onClick={() => setAmountTouched(takeFirst)} className="rounded-full border border-accent/40 bg-accent-soft px-3 py-1 font-semibold text-accent">
          👑 Take #1 · {fmt(takeFirst)}
        </button>
      </div>

      <p className="mt-3 min-h-5 text-center text-sm text-muted" aria-live="polite">
        {resolved && !resolved.ok ? (
          <span className="text-down">{resolved.message}</span>
        ) : checkMsg ? (
          <span className="text-down">{checkMsg}</span>
        ) : preview?.check.ok ? (
          <>
            Places you{" "}
            {preview.boards
              .filter((b) => b.rankAfter)
              .sort((a, b) => (b.boardKey === viewedKey ? 1 : 0) - (a.boardKey === viewedKey ? 1 : 0))
              .slice(0, 4)
              .map((b, i) => (
                <span key={b.boardKey}>
                  {i > 0 && " · "}
                  <b className="text-fg">#{b.rankAfter}</b> {boardLabel(b.boardKey, categories)}
                </span>
              ))}
            {existingTotal > 0 && <> · you pay only <b className="text-fg">{fmt(charge ?? 0)}</b> more</>}
          </>
        ) : null}
      </p>

      <AnimatePresence initial={false}>
        {open && canOpen && (
          <motion.form
            action={action}
            key="pay"
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            className="mx-auto mt-4 max-w-3xl overflow-hidden"
          >
            <div className="rounded-3xl border border-line bg-elev p-5 shadow-[0_20px_60px_-30px_var(--accent-glow)]">
              <input type="hidden" name="input" value={input.trim()} />
              <input type="hidden" name="region" value={region} />
              <input type="hidden" name="amountUnits" value={shownAmount} />
              <input type="hidden" name="categorySlug" value={category || "other"} />
              {initial?.retakeToken && <input type="hidden" name="retakeToken" value={initial.retakeToken} />}

              <div className="flex items-center gap-3">
                <ListingLogo src={displayLogo} name={displayTitle ?? input} size={48} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{displayTitle ?? input}</p>
                  <p className="truncate text-sm text-muted">
                    {resolved?.existing
                      ? existingTotal > 0
                        ? `Already on this board with ${fmt(existingTotal)} — new total ${fmt(shownAmount)}`
                        : "Already listed — this is its first bid on this board"
                      : resolved?.preview?.tagline ?? "New listing"}
                  </p>
                </div>
                <div className="text-right">
                  <AnimatedNumber value={charge ?? shownAmount} format={fmt} className="tabular block font-mono text-2xl font-bold" />
                  <span className="text-xs text-muted">to pay now</span>
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <input
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  aria-label="Email for receipt and outbid alerts"
                  autoComplete="email"
                  className={field}
                />
                {region === "in" && !resolved?.existing ? (
                  <select name="city" aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={cn(field, !city && "text-faint")}>
                    <option value="">City (optional)</option>
                    {INDIA_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {CITY_NAMES[c]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="flex items-center gap-2 px-1 text-sm text-muted">
                    <ShieldCheck className="size-4 text-up" /> Receipt + outbid alerts go to this email.
                  </p>
                )}
              </div>

              <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-muted">
                <input type="checkbox" name="termsAccepted" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
                <span>
                  I agree to the{" "}
                  <a href="/rules" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-fg">
                    Rules
                  </a>{" "}
                  and{" "}
                  <a href="/terms" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-fg">
                    Terms
                  </a>
                  : this is <b className="text-fg">paid placement</b>, rank is decided when the payment confirms, and there&apos;s no refund if someone outbids me.
                </span>
              </label>

              {state && <p className="mt-3 rounded-xl bg-down/10 px-3 py-2 text-sm text-down">{state.message}</p>}

              <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row">
                <button
                  disabled={!canPay}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-fg px-6 font-semibold text-bg transition hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                >
                  {pending ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
                  Pay {fmt(charge ?? shownAmount)} {region === "in" ? "· UPI / card" : "· card"}
                </button>
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Check className="size-3.5 text-up" /> Secure checkout by Dodo Payments · {region === "in" ? "UPI, RuPay, Visa, Mastercard" : "Visa, Mastercard, Apple Pay, Google Pay"}
                </p>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </section>
  );
}

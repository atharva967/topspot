"use client";

import { useActionState, useEffect, useState } from "react";
import { startClaimAction, type ClaimFormState } from "@/app/actions/claim";

interface Preview {
  currentTotalUnits: number;
  check: { ok: boolean; chargeUnits?: number; code?: string; minTotalUnits?: number };
  boards: { boardKey: string; rankAfter: number | null; totalToTakeFirstUnits: number }[];
  identity: { display: string; existing: boolean } | null;
}

const field = "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

export function ClaimForm({ categories, cities }: { categories: { slug: string; name: string }[]; cities: { slug: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ClaimFormState, FormData>(startClaimAction, null);
  const [region, setRegion] = useState<"in" | "global">("in");
  const [input, setInput] = useState("");
  const [amount, setAmount] = useState(499);
  const [category, setCategory] = useState("saas");
  const [city, setCity] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const q = new URLSearchParams({ region, amount: String(amount || 1), category, ...(input ? { input } : {}), ...(city && region === "in" ? { city } : {}) });
      const res = await fetch(`/api/claim-preview?${q}`, { signal: ctrl.signal }).catch(() => null);
      if (res?.ok) setPreview(await res.json());
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [region, input, amount, category, city]);

  const cur = region === "in" ? "₹" : "$";
  return (
    <form action={action} className="mt-6 grid gap-4">
      <div className="flex gap-2">
        {(["in", "global"] as const).map((r) => (
          <label key={r} className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center ${region === r ? "border-orange-500 bg-orange-50 dark:bg-orange-950" : "border-zinc-300 dark:border-zinc-700"}`}>
            <input type="radio" name="region" value={r} checked={region === r} onChange={() => setRegion(r)} className="sr-only" />
            {r === "in" ? "🇮🇳 India ₹" : "🌍 Global $"}
          </label>
        ))}
      </div>
      <input name="input" placeholder="acme.com or @handle" className={field} value={input} onChange={(e) => setInput(e.target.value)} required />
      <div className="grid grid-cols-2 gap-2">
        <select name="categorySlug" className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="city" className={field} value={city} onChange={(e) => setCity(e.target.value)} disabled={region !== "in"}>
          <option value="">City (optional)</option>
          {cities.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <label className="grid gap-1 text-sm">
        New total ({cur})
        <input name="amountUnits" type="number" min={1} step={1} className={field} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
      </label>

      {preview && (
        <div className="rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-900">
          {preview.identity?.existing && <p>Already on the board with {cur}{preview.currentTotalUnits} — you pay only the difference.</p>}
          {preview.check.ok ? (
            <p>
              You pay <b>{cur}{preview.check.chargeUnits}</b> →{" "}
              {preview.boards.map((b) => `#${b.rankAfter} ${b.boardKey.replace(/:\d{4}-\d{2}-\d{2}$/, "")}`).join(" · ")}
            </p>
          ) : (
            <p className="text-red-600">Not valid yet ({preview.check.code}{preview.check.minTotalUnits ? `, min ${cur}${preview.check.minTotalUnits}` : ""})</p>
          )}
          <p className="text-zinc-500">Take #1 all-time: {cur}{preview.boards[0]?.totalToTakeFirstUnits}</p>
        </div>
      )}

      <input name="email" type="email" placeholder="you@company.com" className={field} required />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="termsAccepted" /> I agree to the rules (paid placement, no refund if outbid)
      </label>
      {state && <p className="text-sm text-red-600">{state.message}</p>}
      <button disabled={pending} className="rounded-xl bg-orange-600 px-4 py-3 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
        {pending ? "Starting checkout…" : "Continue to payment"}
      </button>
    </form>
  );
}

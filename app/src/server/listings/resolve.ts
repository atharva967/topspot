/** Turns raw user input into a listing identity, following short links server-side. techspec.md §6.1 step 3 */
import { isShortenerError, parseListingInput, type IdentityResult } from "./identity";
import { safeFetch, UnsafeUrlError, type SafeFetchOptions } from "../net/safe-fetch";

export async function resolveListingInput(input: string, fetchOpts: Omit<SafeFetchOptions, "method"> = {}): Promise<IdentityResult> {
  const first = parseListingInput(input);
  if (!isShortenerError(first)) return first;
  try {
    const res = await safeFetch(first.resolveUrl, { ...fetchOpts, method: "GET", maxBytes: 1, timeoutMs: 3000 });
    const final = parseListingInput(res.finalUrl);
    if (isShortenerError(final)) return { ok: false, code: "SHORTENER", message: "Paste the final link instead of a short link." };
    return final;
  } catch (err) {
    const why = err instanceof UnsafeUrlError ? err.message : "the short link could not be opened";
    return { ok: false, code: "SHORTENER", message: `Couldn't follow that short link (${why}). Paste the final link instead.` };
  }
}

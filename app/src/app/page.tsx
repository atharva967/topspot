import { redirect } from "next/navigation";

/** "/" is normally redirected by src/proxy.ts to /in or /global; this is the fallback. */
export default function Home() {
  redirect("/global");
}

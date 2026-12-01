"use client";

/* eslint-disable @next/next/no-img-element -- remote logos from arbitrary hosts; next/image would need every host allow-listed */
import { useState } from "react";
import { cn } from "@/lib/cn";

function hue(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** Listing logo with a generated gradient-initial fallback. */
export function ListingLogo({ src, name, size = 44, className }: { src: string | null; name: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const letter = name.replace(/^@/, "").trim().charAt(0).toUpperCase() || "?";
  const h = hue(name);
  const style = { width: size, height: size };

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-xl border border-line bg-white object-contain p-1", className)}
        style={style}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-xl font-display font-bold text-white shadow-inner", className)}
      style={{ ...style, fontSize: size * 0.42, background: `linear-gradient(135deg, hsl(${h} 80% 58%), hsl(${(h + 40) % 360} 85% 45%))` }}
    >
      {letter}
    </span>
  );
}

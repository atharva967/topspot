"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

type Format = "html" | "markdown";

/** "Add the badge to your site": live preview + copy-paste code (prd F-20). */
export function BadgeEmbed({ imageUrl, html, markdown, className }: { imageUrl: string; html: string; markdown: string; className?: string }) {
  const [format, setFormat] = useState<Format>("html");
  const [copied, setCopied] = useState(false);
  const code = format === "html" ? html : markdown;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked (e.g. insecure context): the code stays selectable in the box.
    }
  };

  return (
    <div className={cn("text-left", className)}>
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- live SVG from our own badge route */}
        <img src={imageUrl} alt="Your live TopSpot badge" height={28} className="h-7 w-auto" />
        <div className="ml-auto flex rounded-lg border border-line p-0.5 text-xs">
          {(["html", "markdown"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              aria-pressed={format === f}
              className={cn("rounded-md px-2.5 py-1 font-semibold", format === f ? "bg-fg text-bg" : "text-muted hover:text-fg")}
            >
              {f === "html" ? "HTML" : "Markdown"}
            </button>
          ))}
        </div>
      </div>
      <div className="relative mt-3">
        <pre className="overflow-x-auto rounded-xl border border-line bg-sunken p-3 pr-24 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap select-all">{code}</pre>
        <button
          type="button"
          onClick={copy}
          className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg border border-line bg-elev px-2.5 py-1 text-xs font-semibold hover:border-accent hover:text-accent"
        >
          {copied ? <Check className="size-3.5 text-up" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-2 text-xs text-faint">The badge updates itself (every ~5 min) and links to your TopSpot page.</p>
    </div>
  );
}

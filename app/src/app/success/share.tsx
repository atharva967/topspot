"use client";

import confetti from "canvas-confetti";
import { Check, Copy, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";

export function Celebrate() {
  useEffect(() => {
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f26b1d";
    const fire = (x: number) =>
      confetti({ particleCount: 70, spread: 70, startVelocity: 45, origin: { x, y: 0.35 }, colors: ["#f7c948", "#e8a317", "#ffffff", accent], disableForReducedMotion: true });
    void fire(0.3);
    const t = setTimeout(() => void fire(0.7), 250);
    return () => clearTimeout(t);
  }, []);
  return null;
}

function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.3-8.3L2 3h6.3l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" />
    </svg>
  );
}

function InMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={`grid place-items-center rounded-[3px] bg-current text-[9px] leading-none font-black ${className ?? ""}`}>
      <span className="text-bg">in</span>
    </span>
  );
}

export function ShareButtons({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const enc = encodeURIComponent;
  const links = [
    { label: "X", icon: XMark, href: `https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}` },
    { label: "LinkedIn", icon: InMark, href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { label: "WhatsApp", icon: MessageCircle, href: `https://wa.me/?text=${enc(`${text} ${url}`)}` },
  ];
  return (
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      {links.map((l) => (
        <a
          key={l.label}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elev px-4 py-2 text-sm font-semibold transition hover:border-accent hover:text-accent"
        >
          <l.icon className="size-4" /> Share on {l.label}
        </a>
      ))}
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(url).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elev px-4 py-2 text-sm font-semibold transition hover:border-accent hover:text-accent"
      >
        {copied ? <Check className="size-4 text-up" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}

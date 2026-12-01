/**
 * Email templates — inline-styled HTML (works in Gmail/Outlook) + plain-text versions.
 * All user-provided strings go through esc().
 */

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const ACCENT = { in: "#f26b1d", global: "#6d4aff" } as const;

function layout(opts: { region: "in" | "global"; preheader: string; body: string; footer: string }): string {
  const accent = ACCENT[opts.region];
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f6f4ef;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#16140f">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f4ef;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e8e4dc">
<tr><td style="padding:18px 24px;background:${accent};color:#fff;font-weight:800;font-size:18px;letter-spacing:-.01em">TopSpot</td></tr>
<tr><td style="padding:24px">${opts.body}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e8e4dc;color:#8a857a;font-size:12px;line-height:1.5">${opts.footer}</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href: string, label: string, color: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:15px">${esc(label)}</a>`;
}

// ---------------------------------------------------------------------------

export interface OutbidEmailInput {
  region: "in" | "global";
  listingTitle: string;
  rivalTitle: string | null;
  /** Subject line start, e.g. "Zeta took #1 from Acme" or "Acme dropped to #4". */
  summary: string;
  /** Primary loss, e.g. "#1 on the India board". */
  headline: string;
  /** Other boards lost in the same move. */
  otherLosses: string[];
  retakePrice: string;
  retakeUrl: string;
  listingUrl: string;
  unsubscribeUrl: string;
}

export function outbidEmail(i: OutbidEmailInput) {
  const accent = ACCENT[i.region];
  const who = i.rivalTitle ? `${i.rivalTitle} just passed ${i.listingTitle}` : `${i.listingTitle} was passed`;
  const subject = `${i.summary} — retake for ${i.retakePrice}`;
  const others = i.otherLosses.length
    ? `<p style="margin:16px 0 0;color:#6b665c;font-size:13px">Also changed: ${i.otherLosses.map(esc).join(" · ")}</p>`
    : "";
  const html = layout({
    region: i.region,
    preheader: `${who}. Retake for ${i.retakePrice}.`,
    body: `<p style="margin:0;color:#6b665c;font-size:13px;text-transform:uppercase;letter-spacing:.08em;font-weight:700">Outbid alert</p>
<h1 style="margin:8px 0 6px;font-size:24px;line-height:1.25">${esc(who)}</h1>
<p style="margin:0 0 20px;font-size:15px;color:#3b382f">You lost <b>${esc(i.headline)}</b>. Win it back now — it takes one tap.</p>
${button(i.retakeUrl, `Retake for ${i.retakePrice}`, accent)}
<p style="margin:12px 0 0;color:#8a857a;font-size:12px">The price is recalculated live when you open the link, in case someone else bids in the meantime.</p>
${others}
<p style="margin:20px 0 0;font-size:13px"><a href="${esc(i.listingUrl)}" style="color:${accent}">See your listing's ranks and history →</a></p>`,
    footer: `You're getting this because you bid on ${esc(i.listingTitle)} on TopSpot. <a href="${esc(i.unsubscribeUrl)}" style="color:#8a857a">Turn off these alerts</a>.`,
  });
  const text = `${who}.
You lost ${i.headline}.

Retake for ${i.retakePrice}: ${i.retakeUrl}
(Price is recalculated live when you open the link.)
${i.otherLosses.length ? `\nAlso changed: ${i.otherLosses.join(" · ")}\n` : ""}
Your listing: ${i.listingUrl}

Turn off these alerts: ${i.unsubscribeUrl}`;
  return { subject, html, text };
}

// ---------------------------------------------------------------------------

export interface ReceiptEmailInput {
  region: "in" | "global";
  listingTitle: string;
  amount: string;
  newTotal: string;
  ranks: { label: string; rank: number }[];
  listingUrl: string;
  ledgerRef: string | null;
  paidAt: string;
}

export function receiptEmail(i: ReceiptEmailInput) {
  const accent = ACCENT[i.region];
  const rows = i.ranks
    .map((r) => `<tr><td style="padding:6px 0;color:#6b665c">${esc(r.label)}</td><td style="padding:6px 0;text-align:right;font-weight:700">#${r.rank}</td></tr>`)
    .join("");
  const subject = `You're #${i.ranks[0]?.rank ?? "–"} on TopSpot — receipt for ${i.amount}`;
  const html = layout({
    region: i.region,
    preheader: `${i.listingTitle} is #${i.ranks[0]?.rank ?? "–"}. Payment ${i.amount} confirmed.`,
    body: `<p style="margin:0;color:#16a34a;font-size:13px;text-transform:uppercase;letter-spacing:.08em;font-weight:700">Payment confirmed</p>
<h1 style="margin:8px 0 14px;font-size:24px">${esc(i.listingTitle)} is on the board 🎉</h1>
<table role="presentation" width="100%" style="font-size:14px;border-collapse:collapse">${rows}
<tr><td style="padding:10px 0 4px;border-top:1px solid #e8e4dc;color:#6b665c">Paid now</td><td style="padding:10px 0 4px;border-top:1px solid #e8e4dc;text-align:right;font-weight:700">${esc(i.amount)}</td></tr>
<tr><td style="padding:4px 0;color:#6b665c">Total on this board</td><td style="padding:4px 0;text-align:right;font-weight:700">${esc(i.newTotal)}</td></tr>
</table>
<p style="margin:18px 0 20px;font-size:14px;color:#3b382f">🔔 Outbid alerts are on — we'll email you the moment someone passes you, with a one-tap link to win the spot back.</p>
${button(i.listingUrl, "View your listing", accent)}`,
    footer: `Paid ${esc(i.paidAt)}${i.ledgerRef ? ` · ledger ref ${esc(i.ledgerRef)}` : ""}. Paid placement on TopSpot is advertising, not an endorsement. No refund if outbid.`,
  });
  const text = `${i.listingTitle} is on the board.
${i.ranks.map((r) => `${r.label}: #${r.rank}`).join("\n")}
Paid now: ${i.amount}
Total on this board: ${i.newTotal}

Outbid alerts are on.
Your listing: ${i.listingUrl}
${i.ledgerRef ? `Ledger ref: ${i.ledgerRef}` : ""}`;
  return { subject, html, text };
}

// ---------------------------------------------------------------------------

/** Owner notice when moderation hides or removes a listing (appflow §4.7: "Hide → off boards, owner emailed"). */
export function moderationEmail(i: { title: string; action: "hidden" | "rejected"; reason: string; refunded: boolean; contactUrl: string }) {
  const removed = i.action === "rejected";
  const subject = removed ? `${i.title} was removed from TopSpot` : `${i.title} is hidden while we review it`;
  const money = removed
    ? i.refunded
      ? "Your payments are being refunded in full to the original payment method."
      : "This listing broke the TopSpot rules, so payments are not refunded."
    : "Your payments and rank are kept. If the review clears it, the listing comes back at the same rank.";
  const html = layout({
    region: "in",
    preheader: subject,
    body: `<h1 style="margin:0 0 10px;font-size:22px">${esc(subject)}</h1>
<p style="margin:0 0 12px;font-size:15px;color:#3b382f">Reason: <b>${esc(i.reason)}</b></p>
<p style="margin:0 0 20px;font-size:15px;color:#3b382f">${esc(money)}</p>
${button(i.contactUrl, "Reply or appeal", "#16140f")}`,
    footer: "You get this email because you listed this product on TopSpot.",
  });
  const text = `${subject}\n\nReason: ${i.reason}\n${money}\n\nReply or appeal: ${i.contactUrl}`;
  return { subject, html, text };
}

export function magicLinkEmail(i: { url: string; minutes: number }) {
  const subject = "Your TopSpot login link";
  const html = layout({
    region: "in",
    preheader: `Log in to your TopSpot dashboard. The link works for ${i.minutes} minutes.`,
    body: `<h1 style="margin:0 0 10px;font-size:22px">Log in to TopSpot</h1>
<p style="margin:0 0 20px;font-size:15px;color:#3b382f">Tap the button to open your dashboard — clicks, rank history, alerts and listing edits.</p>
${button(i.url, "Log in to my dashboard", "#16140f")}
<p style="margin:16px 0 0;color:#8a857a;font-size:12px">This link works once and expires in ${i.minutes} minutes. If you didn't ask for it, you can ignore this email.</p>`,
    footer: "TopSpot never asks for a password.",
  });
  const text = `Log in to TopSpot: ${i.url}\n\nThis link works once and expires in ${i.minutes} minutes. If you didn't ask for it, ignore this email.`;
  return { subject, html, text };
}

/**
 * Share-image layouts for next/og (Satori: inline styles only, every multi-child box is flex).
 * No remote images: listing logos are user URLs, so cards use a letter avatar instead of fetching them.
 */
import type { RegionCode } from "@/server/config/regions";

export const OG_SIZE = { width: 1200, height: 630 };

const COLORS: Record<RegionCode | "brand", [string, string]> = {
  in: ["#f26b1d", "#f5a524"],
  global: ["#6d4aff", "#3b82f6"],
  brand: ["#f26b1d", "#6d4aff"],
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function Mark({ size = 56, colors }: { size?: number; colors: [string, string] }) {
  const bar = (h: number, o = 1) => <div style={{ width: size * 0.16, height: size * h, background: "#fff", opacity: o, borderRadius: size * 0.05 }} />;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})`,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        gap: size * 0.07,
        paddingBottom: size * 0.2,
      }}
    >
      {bar(0.28)}
      {bar(0.5)}
      {bar(0.2, 0.6)}
    </div>
  );
}

function Frame({ colors, kicker, children, footer }: { colors: [string, string]; kicker: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: `linear-gradient(160deg, ${colors[0]}26 0%, #0c0b10 45%, #0c0b10 100%)`,
        backgroundColor: "#0c0b10",
        color: "#f5f3ee",
        padding: 64,
        position: "relative",
        fontFamily: "Inter, 'Inter Ext'",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <Mark colors={colors} />
        <div style={{ display: "flex", fontSize: 36, fontWeight: 800 }}>TopSpot</div>
        <div style={{ display: "flex", marginLeft: 12, fontSize: 26, color: "#a8a3b5" }}>{kicker}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>{children}</div>
      <div style={{ display: "flex", alignItems: "center", fontSize: 26, color: "#a8a3b5" }}>{footer}</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 10, background: `linear-gradient(90deg, ${colors[0]}, ${colors[1]})`, display: "flex" }} />
    </div>
  );
}

export function BrandCard() {
  const c = COLORS.brand;
  return (
    <Frame colors={c} kicker="India ₹ · Global $" footer={<span>Outbid alerts · real click stats · public ledger</span>}>
      <div style={{ display: "flex", fontSize: 88, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>Rank is what you pay.</div>
      <div style={{ display: "flex", marginTop: 20, fontSize: 34, color: "#cfcad8" }}>Put your product on the leaderboard. Pay more, climb higher.</div>
    </Frame>
  );
}

export interface OgRow {
  rank: number;
  title: string;
  amount: string;
}

export function BoardCard({ region, name, rows, raised, from }: { region: RegionCode; name: string; rows: OgRow[]; raised: string; from: string }) {
  const c = COLORS[region];
  return (
    <Frame colors={c} kicker={`${name} board`} footer={<span>{`${raised} raised · claim a spot from ${from}`}</span>}>
      {rows.length === 0 ? (
        <div style={{ display: "flex", fontSize: 72, fontWeight: 800 }}>{`#1 is open. Claim it from ${from}.`}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {rows.slice(0, 3).map((r) => (
            <div
              key={r.rank}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 24,
                padding: "18px 28px",
                borderRadius: 24,
                background: r.rank === 1 ? `linear-gradient(90deg, ${c[0]}33, ${c[1]}14)` : "#17151e",
                border: `2px solid ${r.rank === 1 ? c[0] : "#26232f"}`,
              }}
            >
              <div style={{ display: "flex", width: 72, fontSize: 44, fontWeight: 800, color: r.rank === 1 ? c[1] : "#a8a3b5" }}>{`#${r.rank}`}</div>
              <div style={{ display: "flex", flex: 1, fontSize: 44, fontWeight: 700 }}>{clip(r.title, 30)}</div>
              <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{r.amount}</div>
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}

export function ListingCard(p: { region: RegionCode | null; boardName: string; title: string; tagline: string | null; rank: number | null; of: number | null; paid: string | null; clicks: number | null }) {
  const c = p.region ? COLORS[p.region] : COLORS.brand;
  const facts = [p.paid ? `${p.paid} paid` : null, p.clicks ? `${p.clicks.toLocaleString("en-IN")} clicks` : null, p.of ? `${p.of} on the board` : null].filter(Boolean).join(" · ");
  return (
    <Frame colors={c} kicker={p.boardName} footer={<span>{facts || "Rank is what you pay."}</span>}>
      <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
        <div
          style={{
            width: 200,
            height: 200,
            borderRadius: 48,
            background: `linear-gradient(135deg, ${c[0]}, ${c[1]})`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 110,
            fontWeight: 800,
            color: "#fff",
          }}
        >
          {(p.title.trim()[0] ?? "?").toUpperCase()}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {p.rank && <div style={{ display: "flex", fontSize: 120, fontWeight: 800, lineHeight: 1, color: c[1] }}>{`#${p.rank}`}</div>}
          <div style={{ display: "flex", marginTop: 8, fontSize: 64, fontWeight: 800, lineHeight: 1.1 }}>{clip(p.title, 28)}</div>
          {p.tagline && <div style={{ display: "flex", marginTop: 12, fontSize: 30, color: "#cfcad8" }}>{clip(p.tagline, 80)}</div>}
        </div>
      </div>
    </Frame>
  );
}

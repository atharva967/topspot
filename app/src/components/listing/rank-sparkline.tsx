/** Tiny SVG chart of rank over time (lower = better, so #1 is drawn at the top). */
export function RankSparkline({ points, width = 280, height = 64 }: { points: { at: string; rank: number | null }[]; width?: number; height?: number }) {
  const ranked = points.filter((p): p is { at: string; rank: number } => p.rank !== null);
  if (ranked.length < 2) return <p className="text-sm text-muted">Rank history appears after the next rank change.</p>;
  const t0 = new Date(ranked[0].at).getTime();
  const t1 = Math.max(t0 + 1, new Date(ranked.at(-1)!.at).getTime());
  const maxRank = Math.max(...ranked.map((p) => p.rank), 3);
  const pad = 6;
  const x = (iso: string) => pad + ((new Date(iso).getTime() - t0) / (t1 - t0)) * (width - pad * 2);
  const y = (r: number) => pad + ((r - 1) / Math.max(1, maxRank - 1)) * (height - pad * 2);
  // step line: rank holds until the next change
  let d = `M${x(ranked[0].at)},${y(ranked[0].rank)}`;
  for (let i = 1; i < ranked.length; i++) d += ` H${x(ranked[i].at)} V${y(ranked[i].rank)}`;
  const last = ranked.at(-1)!;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-16 w-full" role="img" aria-label={`Rank history, now #${last.rank}`}>
      <line x1={pad} x2={width - pad} y1={y(1)} y2={y(1)} stroke="var(--gold-2)" strokeDasharray="3 4" strokeWidth="1" opacity=".6" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx={x(last.at)} cy={y(last.rank)} r="4" fill="var(--accent)" />
    </svg>
  );
}

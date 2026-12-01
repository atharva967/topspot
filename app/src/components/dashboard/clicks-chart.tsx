/** 30-day clicks bar chart (server-rendered SVG, no JS). */
export function ClicksChart({ data }: { data: { day: string; clicks: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.clicks));
  const W = 600;
  const H = 120;
  const gap = 3;
  const bw = (W - gap * (data.length - 1)) / data.length;
  const total = data.reduce((a, d) => a + d.clicks, 0);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-36 w-full" role="img" aria-label={`${total} clicks in the last 30 days`}>
        {data.map((d, i) => {
          const h = d.clicks ? Math.max(3, (d.clicks / max) * H) : 2;
          return (
            <g key={d.day}>
              <rect x={i * (bw + gap)} y={H - h} width={bw} height={h} rx={2} fill={d.clicks ? "var(--accent)" : "var(--line)"}>
                <title>{`${d.day}: ${d.clicks} click${d.clicks === 1 ? "" : "s"}`}</title>
              </rect>
            </g>
          );
        })}
        <text x="0" y={H + 14} fontSize="11" fill="var(--fg-faint)">
          {data[0]?.day.slice(5)}
        </text>
        <text x={W} y={H + 14} fontSize="11" fill="var(--fg-faint)" textAnchor="end">
          today
        </text>
      </svg>
    </figure>
  );
}

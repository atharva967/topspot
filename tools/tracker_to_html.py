"""tracker.md -> print-ready HTML (Mermaid charts rendered in the browser, then printed to PDF)."""
import re
import sys
from datetime import date

import markdown

src, out = sys.argv[1], sys.argv[2]
md = open(src, encoding="utf-8").read()

md = re.sub(r"^# .*\n", "", md, count=1)
md = re.sub(r"^_Last updated:.*_\n", "", md, flags=re.M)

# Build-step progress from the flowchart classes in "## Build steps"
steps_block = md.split("## Build steps")[1].split("```")[1] if "## Build steps" in md else ""
done = len(re.findall(r":::done", steps_block))
total = 9
pct = round(done / total * 100)


def donut(match: re.Match) -> str:
    """Replace the Mermaid pie with a compact CSS donut (fixed colours: done green, in progress amber, to do grey)."""
    vals = dict(re.findall(r'"([^"]+)"\s*:\s*(\d+)', match.group(0)))
    d, ip, td = int(vals.get("Done", 0)), int(vals.get("In progress", 0)), int(vals.get("To do", 0))
    tot = max(1, d + ip + td)
    a, b = d / tot * 100, (d + ip) / tot * 100
    return (
        f'<div class="donutwrap"><div class="donut" style="background: conic-gradient(#16a34a 0 {a:.2f}%, '
        f'#f59e0b {a:.2f}% {b:.2f}%, #e5e7eb {b:.2f}% 100%)"><div class="hole"><b>{round(d / tot * 100)}%</b>'
        f'<span>done</span></div></div><ul class="legend">'
        f'<li><i style="background:#16a34a"></i>Done <b>{d}</b></li>'
        f'<li><i style="background:#f59e0b"></i>In progress <b>{ip}</b></li>'
        f'<li><i style="background:#e5e7eb"></i>To do <b>{td}</b></li></ul></div>\n'
    )


md = re.sub(r"```mermaid[ \t]*\npie[\s\S]*?```", donut, md, count=1)


def bars(match: re.Match) -> str:
    """Replace a Mermaid xychart with simple labelled HTML bars (uses the chart's own title)."""
    block = match.group(0)
    title_m = re.search(r'title\s+"([^"]+)"', block)
    title = title_m.group(1) if title_m else "Automated tests passing"
    labels = re.findall(r'"([^"]+)"', re.search(r"x-axis \[(.*?)\]", block).group(1))
    values = [int(v) for v in re.search(r"bar \[(.*?)\]", block).group(1).split(",")]
    top = max(values) or 1
    cols = "".join(
        f'<div class="col"><b>{v}</b><div class="barv" style="height:{max(v / top * 150, 3):.0f}px"></div><span>{l}</span></div>'
        for l, v in zip(labels, values)
    )
    return f'<div class="bars"><p class="bars-title">{title}</p><div class="cols">{cols}</div></div>\n'


md = re.sub(r"```mermaid[ \t]*\nxychart-beta[\s\S]*?```", bars, md)

body = markdown.markdown(md, extensions=["tables", "fenced_code"])
body = re.sub(
    r'<pre><code class="language-mermaid">(.*?)</code></pre>',
    lambda m: f'<div class="chart"><pre class="mermaid">{m.group(1)}</pre></div>',
    body,
    flags=re.S,
)
parts = re.split(r"(?=<h2>)", body)
body = "".join(f'<section class="card">{p}</section>' if p.startswith("<h2>") else p for p in parts)

CSS = """
  @page { size: A4; margin: 14mm 12mm 14mm 12mm; }
  :root { --ink:#16140f; --muted:#6b665c; --line:#e8e4dc; }
  * { box-sizing: border-box; }
  html, body { margin:0; background:#fff; color:var(--ink); font-family: Inter, system-ui, sans-serif; font-size: 11.5px;
               line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .cover { border-radius: 16px; padding: 22px 24px; color:#fff; margin-bottom: 14px;
           background: linear-gradient(120deg, #f26b1d, #f5a524 55%, #6d4aff); }
  .cover h1 { font-family: 'Bricolage Grotesque', Inter, sans-serif; font-size: 30px; margin: 0; letter-spacing:-.02em; }
  .cover p { margin: 4px 0 0; opacity:.95; font-size: 12px; }
  .bar { margin-top: 14px; height: 12px; border-radius: 99px; background: rgba(255,255,255,.35); overflow:hidden; }
  .bar span { display:block; height:100%; background:#fff; border-radius:99px; }
  .barlabel { display:flex; justify-content:space-between; font-size:11px; margin-top:5px; font-weight:600; }
  .card { border:1px solid var(--line); border-radius: 14px; padding: 12px 16px 10px; margin: 0 0 12px;
          break-inside: avoid; page-break-inside: avoid; }
  h2 { font-family: 'Bricolage Grotesque', Inter, sans-serif; font-size: 17px; margin: 2px 0 8px; }
  p { margin: 6px 0; color: var(--muted); }
  table { width:100%; border-collapse: collapse; margin: 6px 0 4px; font-size: 11px; }
  th, td { text-align:left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: 10px; text-transform: uppercase; letter-spacing:.06em; color: var(--muted); background:#faf8f4; }
  .chart { display:flex; justify-content:center; margin: 6px 0; }
  pre.mermaid { margin:0; font-family: inherit; width:100%; display:flex; justify-content:center; }
  .chart.wide svg { width:100% !important; max-width:100% !important; height:auto !important; }
  .chart.tall svg { max-height: 560px !important; width:auto !important; max-width:100% !important; }
  .donutwrap { display:flex; align-items:center; gap:28px; justify-content:center; padding:6px 0; }
  .donut { width:150px; height:150px; border-radius:50%; display:grid; place-items:center; }
  .hole { width:96px; height:96px; border-radius:50%; background:#fff; display:flex; flex-direction:column;
          align-items:center; justify-content:center; }
  .hole b { font-family:'Bricolage Grotesque',Inter,sans-serif; font-size:28px; line-height:1; }
  .hole span { color:var(--muted); font-size:11px; }
  .legend { list-style:none; padding:0; margin:0; font-size:13px; }
  .legend li { display:flex; align-items:center; gap:8px; margin:6px 0; }
  .legend i { width:14px; height:14px; border-radius:4px; display:inline-block; }
  .bars { padding: 4px 0 26px; }
  .bars-title { text-align:center; margin: 0 0 8px; color: var(--ink); font-weight:600; }
  .cols { display:flex; align-items:flex-end; justify-content:center; gap: 56px; height: 190px; border-bottom: 2px solid var(--ink); }
  .col { display:flex; flex-direction:column; align-items:center; justify-content:flex-end; width: 90px; }
  .col b { font-size: 15px; margin-bottom: 4px; }
  .barv { width: 100%; background: linear-gradient(180deg, #f5a524, #f26b1d); border-radius: 8px 8px 0 0; }
  .col span { position: relative; top: 20px; color: var(--muted); font-size: 12px; height: 0; }
  footer { text-align:center; color: var(--muted); font-size: 10px; margin-top: 8px; }
"""

SCRIPT = """
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'loose', theme: 'base',
    themeVariables: {
      fontFamily: 'Inter, sans-serif', fontSize: '14px',
      primaryColor: '#fff1e6', primaryBorderColor: '#f26b1d', primaryTextColor: '#16140f',
      lineColor: '#a29c90', secondaryColor: '#efeaff', tertiaryColor: '#f3f1ec',
      xyChart: { plotColorPalette: '#f26b1d' }
    },
    gantt: { barHeight: 20, barGap: 6, fontSize: 12, sectionFontSize: 12, leftPadding: 150, rightPadding: 40, useWidth: 760, topAxis: false },
    flowchart: { htmlLabels: true, curve: 'basis', useMaxWidth: true, nodeSpacing: 22, rankSpacing: 28, padding: 10 },
    xyChart: { width: 560, height: 250 }
  });
  mermaid.run({ querySelector: 'pre.mermaid' }).then(() => {
    document.querySelectorAll('.chart svg').forEach((svg) => {
      const vb = (svg.getAttribute('viewBox') || '').split(/\\s+/).map(Number);
      const w = vb[2] || svg.getBBox().width, h = vb[3] || svg.getBBox().height;
      svg.closest('.chart').classList.add(w / h > 1.6 ? 'wide' : 'tall');
    });
    document.body.setAttribute('data-ready', '1');
  });
"""

page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>TopSpot · Project Tracker</title>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style>
</head><body>
<div class="cover">
  <h1>TopSpot · Project Tracker</h1>
  <p>Global + India pay-to-rank leaderboard · TechnoTribes · {date.today().strftime('%d %b %Y')}</p>
  <div class="bar"><span style="width:{pct}%"></span></div>
  <div class="barlabel"><span>MVP build: {done} of {total} steps done</span><span>{pct}%</span></div>
</div>
{body}
<footer>Generated from tracker.md · TopSpot</footer>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>
<script>{SCRIPT}</script>
</body></html>"""
open(out, "w", encoding="utf-8").write(page)
print(f"wrote {out} ({done}/{total} steps, {pct}%)")

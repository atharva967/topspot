"""Any project .md -> print-ready HTML (cover with title/category/tags, contents, Mermaid diagrams rendered in the browser).

Usage: python md_to_html.py SRC.md OUT.html --title "..." --category "..." --tags "a,b,c" [--source "docs/x.md"]
The HTML is printed to PDF by tools/make-pdfs.ps1 (headless Microsoft Edge).
"""
import argparse
import html
import re
from datetime import date

import markdown

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("out")
ap.add_argument("--title", required=True)
ap.add_argument("--category", required=True)
ap.add_argument("--tags", default="")
ap.add_argument("--source", default="")
a = ap.parse_args()

md = open(a.src, encoding="utf-8").read()
md = re.sub(r"\A\s*# .*\n", "", md, count=1)  # the cover shows the title

body = markdown.markdown(md, extensions=["tables", "fenced_code", "sane_lists", "toc"], extension_configs={"toc": {"permalink": False}})
body = re.sub(
    r'<pre><code class="language-mermaid">(.*?)</code></pre>',
    lambda m: f'<div class="chart"><pre class="mermaid">{m.group(1)}</pre></div>',
    body,
    flags=re.S,
)

heads = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)
toc = ""
if len(heads) >= 3:
    items = "".join(f'<li><a href="#{i}">{re.sub(r"<[^>]+>", "", t)}</a></li>' for i, t in heads)
    toc = f'<nav class="toc"><p class="toc-title">Contents</p><ul>{items}</ul></nav>'

tags = [t.strip() for t in a.tags.split(",") if t.strip()]
chips = "".join(f"<span>#{html.escape(t)}</span>" for t in tags)

CSS = """
  @page { size: A4; margin: 15mm 13mm 16mm 13mm; }
  :root { --ink:#16140f; --muted:#5f5a50; --line:#e8e4dc; --soft:#faf8f4; --accent:#f26b1d; }
  * { box-sizing: border-box; }
  html, body { margin:0; background:#fff; color:var(--ink); font-family: Inter, system-ui, sans-serif; font-size: 11px;
               line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .cover { border-radius: 16px; padding: 22px 24px 18px; color:#fff; margin-bottom: 16px;
           background: linear-gradient(120deg, #f26b1d, #f5a524 55%, #6d4aff); break-inside: avoid; }
  .kicker { font-size: 10.5px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; opacity: .9; }
  .cover h1 { font-family: 'Bricolage Grotesque', Inter, sans-serif; font-size: 28px; line-height: 1.12; margin: 6px 0 0; letter-spacing:-.02em; }
  .cover .meta { margin-top: 6px; font-size: 11px; opacity: .95; }
  .chips { margin-top: 12px; display:flex; flex-wrap:wrap; gap:6px; }
  .chips span { background: rgba(255,255,255,.22); border: 1px solid rgba(255,255,255,.45); border-radius: 99px; padding: 2px 9px; font-size: 10px; font-weight: 600; }
  .toc { border: 1px solid var(--line); border-radius: 12px; padding: 10px 16px; margin: 0 0 16px; background: var(--soft); break-inside: avoid; }
  .toc-title { margin: 0 0 4px; font-weight: 700; color: var(--ink); }
  .toc ul { margin: 0; padding-left: 16px; columns: 2; column-gap: 28px; list-style: square; }
  .toc li { margin: 1px 0; break-inside: avoid; }
  .toc a { color: var(--ink); text-decoration: none; }
  h1, h2, h3, h4 { font-family: 'Bricolage Grotesque', Inter, sans-serif; break-after: avoid; page-break-after: avoid; }
  h1 { font-size: 22px; margin: 22px 0 8px; }
  h2 { font-size: 17px; margin: 22px 0 8px; padding-top: 10px; border-top: 2px solid var(--line); }
  h3 { font-size: 13.5px; margin: 16px 0 6px; }
  h4 { font-size: 12px; margin: 12px 0 4px; }
  p { margin: 6px 0; }
  a { color: #c2410c; text-decoration: none; }
  ul, ol { margin: 6px 0; padding-left: 20px; }
  li { margin: 2px 0; }
  blockquote { margin: 8px 0; padding: 6px 12px; border-left: 3px solid var(--accent); background: #fff7ef; color: var(--muted); break-inside: avoid; }
  blockquote p { margin: 3px 0; }
  table { width:100%; border-collapse: collapse; margin: 8px 0; font-size: 10px; break-inside: auto; }
  tr { break-inside: avoid; }
  th, td { text-align:left; padding: 5px 7px; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: break-word; word-break: normal; hyphens: manual; }
  th { font-size: 9px; text-transform: uppercase; letter-spacing:.05em; color: var(--muted); background: var(--soft); }
  code { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 9.5px; background: #f3f1ec; border-radius: 4px; padding: 1px 4px; }
  pre { background: #16140f; color: #f4f2ee; border-radius: 10px; padding: 10px 12px; overflow: hidden; white-space: pre-wrap;
        overflow-wrap: anywhere; break-inside: avoid; }
  pre code { background: none; color: inherit; padding: 0; font-size: 9.5px; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 14px 0; }
  .chart { display:flex; justify-content:center; margin: 10px 0; break-inside: avoid; }
  pre.mermaid { background: none; color: inherit; padding: 0; margin: 0; width: 100%; display:flex; justify-content:center; }
  .chart svg { max-width: 100% !important; height: auto !important; max-height: 640px; }
  footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid var(--line); text-align:center; color: var(--muted); font-size: 9.5px; }
"""

SCRIPT = """
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'loose', theme: 'base',
    themeVariables: { fontFamily: 'Inter, sans-serif', fontSize: '13px', primaryColor: '#fff1e6', primaryBorderColor: '#f26b1d',
      primaryTextColor: '#16140f', lineColor: '#a29c90', secondaryColor: '#efeaff', tertiaryColor: '#f3f1ec' },
    flowchart: { htmlLabels: true, curve: 'basis', useMaxWidth: true },
    sequence: { useMaxWidth: true }, gantt: { useWidth: 700 }
  });
  mermaid.run({ querySelector: 'pre.mermaid' }).finally(() => document.body.setAttribute('data-ready', '1'));
"""

title = html.escape(a.title)
source = f" · source: {html.escape(a.source)}" if a.source else ""
page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{title} · TopSpot</title>
<meta name="keywords" content="{html.escape(', '.join(tags))}">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono&display=swap" rel="stylesheet">
<style>{CSS}</style>
</head><body>
<header class="cover">
  <div class="kicker">TopSpot · {html.escape(a.category)}</div>
  <h1>{title}</h1>
  <div class="meta">TechnoTribes · {date.today().strftime('%d %b %Y')}{source}</div>
  <div class="chips">{chips}</div>
</header>
{toc}
{body}
<footer>TopSpot · {title}{source}</footer>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>
<script>{SCRIPT}</script>
</body></html>"""
open(a.out, "w", encoding="utf-8").write(page)
print(f"html: {a.out}")

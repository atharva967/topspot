# Regenerates tracker.pdf from tracker.md (charts rendered by Mermaid in headless Microsoft Edge).
# Usage (from the project folder):  powershell -ExecutionPolicy Bypass -File .\tools\make-tracker-pdf.ps1
# Needs: Python with the `markdown` package, Microsoft Edge, internet (loads Mermaid + fonts from CDNs).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$work = Join-Path $root '.data\tracker-pdf'
New-Item -ItemType Directory -Force $work | Out-Null
python (Join-Path $root 'tools\tracker_to_html.py') (Join-Path $root 'tracker.md') (Join-Path $work 'tracker.html')
$out = Join-Path $root 'tracker.pdf'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$url = 'file:///' + (Join-Path $work 'tracker.html').Replace([char]92, [char]47)
$p = Start-Process -FilePath $edge -PassThru -Wait -WindowStyle Hidden -ArgumentList @(
  '--headless=new', '--disable-gpu', '--no-first-run', "--user-data-dir=`"$work\edge-profile`"",
  '--no-pdf-header-footer', '--run-all-compositor-stages-before-draw', '--virtual-time-budget=20000',
  "--print-to-pdf=`"$out`"", "`"$url`"")
if ($p.ExitCode -ne 0) { throw "Edge exited with $($p.ExitCode)" }
Write-Host "Wrote $out"

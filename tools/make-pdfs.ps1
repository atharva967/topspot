# Builds a PDF for every project document listed in tools\pdf-manifest.json into the pdf\ folder,
# with a cover (title, category, tags), PDF properties (title, subject, keywords = tags) and an index (00-Index.pdf).
# Usage (from the project folder):  powershell -ExecutionPolicy Bypass -File .\tools\make-pdfs.ps1
#   Only some documents:            ... -File .\tools\make-pdfs.ps1 -Only appflow      (matches source or file name)
# Needs: Python with the `markdown` package, Microsoft Edge, Node.js, `npm install` once in tools\ (pdf-lib),
#        internet (Mermaid + fonts load from CDNs while printing).
param([string]$Only = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$tools = Join-Path $root 'tools'
$work = Join-Path $root '.data\pdf-build'
$outDir = Join-Path $root 'pdf'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
New-Item -ItemType Directory -Force $work, $outDir | Out-Null
if (-not (Test-Path (Join-Path $tools 'node_modules\pdf-lib'))) { throw "Run 'npm install' in the tools folder first." }

$items = Get-Content -Raw -Encoding UTF8 (Join-Path $tools 'pdf-manifest.json') | ConvertFrom-Json
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Write-Pdf([string]$html, [string]$pdf) {
  $url = 'file:///' + $html.Replace([char]92, [char]47)
  $p = Start-Process -FilePath $edge -PassThru -Wait -WindowStyle Hidden -ArgumentList @(
    '--headless=new', '--disable-gpu', '--no-first-run', "--user-data-dir=`"$work\edge-profile`"",
    '--no-pdf-header-footer', '--run-all-compositor-stages-before-draw', '--virtual-time-budget=25000',
    "--print-to-pdf=`"$pdf`"", "`"$url`"")
  if ($p.ExitCode -ne 0) { throw "Edge exited with $($p.ExitCode) for $html" }
}

$index = New-Object System.Collections.Generic.List[string]
$index.Add('# Documents')
$index.Add('')
$index.Add('Every project document as a PDF. Tags are also stored in each PDF''s properties (Keywords) for search.')
$index.Add('')
$index.Add('| # | File | Category | Tags | Source |')
$index.Add('|---|---|---|---|---|')

foreach ($it in $items) {
  $num = $it.file.Substring(0, 2)
  $tagText = ($it.tags -split ',' | ForEach-Object { '#' + $_.Trim() }) -join ' '
  $index.Add("| $num | **$($it.title)**<br>``$($it.file)`` | $($it.category) | $tagText | ``$($it.src)`` |")
  if ($Only -and -not ($it.src -like "*$Only*" -or $it.file -like "*$Only*")) { continue }
  $src = Join-Path $root ($it.src.Replace('/', '\'))
  $html = Join-Path $work ([IO.Path]::GetFileNameWithoutExtension($it.file) + '.html')
  $pdf = Join-Path $outDir $it.file
  if ($it.special -eq 'tracker') {
    & python (Join-Path $tools 'tracker_to_html.py') $src $html | Out-Null
  } else {
    & python (Join-Path $tools 'md_to_html.py') $src $html --title $it.title --category $it.category --tags $it.tags --source $it.src | Out-Null
  }
  if ($LASTEXITCODE -ne 0) { throw "Conversion failed for $($it.src)" }
  Write-Pdf $html $pdf
  & node (Join-Path $tools 'pdf-meta.mjs') $pdf --title $it.title --subject $it.category --tags $it.tags
  if ($LASTEXITCODE -ne 0) { throw "Setting PDF properties failed for $($it.file)" }
}

# Keep the root tracker.pdf in sync (it is shared on its own too).
Copy-Item -Force (Join-Path $outDir '04-Tracker-Project-Tracker.pdf') (Join-Path $root 'tracker.pdf')

$indexMd = Join-Path $work '00-index.md'
[IO.File]::WriteAllText($indexMd, ($index -join "`n") + "`n", $utf8)
$indexHtml = Join-Path $work '00-Index.html'
& python (Join-Path $tools 'md_to_html.py') $indexMd $indexHtml --title 'Document Index' --category 'Index' --tags 'index,documents,overview' | Out-Null
$indexPdf = Join-Path $outDir '00-Index.pdf'
Write-Pdf $indexHtml $indexPdf
& node (Join-Path $tools 'pdf-meta.mjs') $indexPdf --title 'Document Index' --subject 'Index' --tags 'index,documents,overview'

Write-Host ("Done: {0} PDFs + index in {1}" -f $items.Count, $outDir)

<#
.SYNOPSIS
  Enable Claude Code Agent Teams (+ logging and quality-gate hooks) in another project folder.

.DESCRIPTION
  Copies this project's Agent Teams setup into -Target:
    <Target>\.claude\settings.json        (created, or merged if one exists)
    <Target>\.claude\hooks\capture-task.mjs
    <Target>\.claude\hooks\task-gate.mjs
    <Target>\agent-teams\prompts\*         (generic review/debug/research prompts as starting points)
    <Target>\agent-teams\session-summary.mjs
  Nothing is installed globally and nothing is downloaded.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File ".\agent-teams\bootstrap.ps1" -Target "F:\my-next-project"
#>
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here

if (-not (Test-Path $Target)) { throw "Target folder does not exist: $Target" }
$Target = (Resolve-Path $Target).Path

New-Item -ItemType Directory -Force (Join-Path $Target '.claude\hooks') | Out-Null
New-Item -ItemType Directory -Force (Join-Path $Target 'agent-teams\prompts') | Out-Null
New-Item -ItemType Directory -Force (Join-Path $Target 'agent-teams\logs') | Out-Null

foreach ($f in 'capture-task.mjs', 'task-gate.mjs') {
  Copy-Item (Join-Path $root ".claude\hooks\$f") (Join-Path $Target ".claude\hooks\$f") -Force
}
Copy-Item (Join-Path $here 'session-summary.mjs') (Join-Path $Target 'agent-teams\session-summary.mjs') -Force
foreach ($p in '02-review-team.md', '03-research-team.md', '04-debug-team.md') {
  $dest = Join-Path $Target "agent-teams\prompts\$p"
  if ($Force -or -not (Test-Path $dest)) { Copy-Item (Join-Path $here "prompts\$p") $dest }
}

# settings.json: merge our keys into an existing file instead of overwriting it
$src = Get-Content (Join-Path $root '.claude\settings.json') -Raw | ConvertFrom-Json
$destPath = Join-Path $Target '.claude\settings.json'
if (Test-Path $destPath) {
  $dst = Get-Content $destPath -Raw | ConvertFrom-Json
  if (-not $dst.env) { $dst | Add-Member -NotePropertyName env -NotePropertyValue ([pscustomobject]@{}) }
  foreach ($k in $src.env.PSObject.Properties.Name) {
    $dst.env | Add-Member -NotePropertyName $k -NotePropertyValue $src.env.$k -Force
  }
  if (-not $dst.teammateMode) { $dst | Add-Member -NotePropertyName teammateMode -NotePropertyValue $src.teammateMode }
  if ($dst.hooks -and $dst.hooks.TaskCompleted -and -not $Force) {
    Write-Warning "Existing TaskCompleted hooks found in $destPath - left untouched (use -Force to replace)."
  } else {
    if (-not $dst.hooks) { $dst | Add-Member -NotePropertyName hooks -NotePropertyValue ([pscustomobject]@{}) }
    $dst.hooks | Add-Member -NotePropertyName TaskCompleted -NotePropertyValue $src.hooks.TaskCompleted -Force
  }
  $json = $dst | ConvertTo-Json -Depth 20
  Copy-Item $destPath "$destPath.bak" -Force
  Write-Host "Merged into existing settings (backup: settings.json.bak)"
} else {
  $json = Get-Content (Join-Path $root '.claude\settings.json') -Raw
}
[System.IO.File]::WriteAllText($destPath, $json, (New-Object System.Text.UTF8Encoding $false))

Write-Host "Agent Teams enabled in $Target"
Write-Host "Next: add a CLAUDE.md describing that project (see claude-agent-teams\claude-md-examples) and restart Claude Code there."

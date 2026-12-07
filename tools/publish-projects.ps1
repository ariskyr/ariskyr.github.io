<#
  Publishes the project tracker to the site: export the public project notes, rebuild the page,
  and commit and push, but only when something changed. Task Scheduler runs it every hour.

    powershell -File tools\publish-projects.ps1 -NotesDir <folder with the project notes>

  It does nothing (and says why in the log) when:
    - the notes folder is missing (the external drive is unplugged),
    - the repo has uncommitted work of yours (it never commits your half-done edits),
    - the export or build fails, or the leak scan on commit finds something. The generated
      files are then put back as they were, so the next run starts clean.
  Pushing runs the tests and the leak scan again in CI before anything deploys.
  Log: logs\publish.log in the repo (ignored by git), newest at the bottom.
#>
param(
  [string]$NotesDir = $env:PROJECT_NOTES,
  [string]$MediaDir = $env:PROJECT_MEDIA
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot          # tools\.. = the site repo
$logFile = Join-Path $repo 'logs\publish.log'
$generated = @('data/projects.json', 'index.html', 'media')
New-Item -ItemType Directory -Force (Split-Path $logFile) | Out-Null

function Write-Log([string]$message) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $message" | Add-Content -Encoding utf8 $logFile
}

# Runs a program and throws with its output when it fails.
function Invoke-Step([string]$program, [string[]]$arguments) {
  # PowerShell 5.1 treats any stderr line of a program as an error under 'Stop'; warnings from
  # git or node are not failures, so only the exit code decides here.
  $ErrorActionPreference = 'Continue'
  $output = & $program @arguments 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "$program $($arguments -join ' ') failed:`n$($output.Trim())" }
}

# Puts the generated files back to the last commit (used after a failed run).
function Undo-Generated {
  & git reset --quiet -- @generated 2>$null
  & git checkout --quiet -- data/projects.json index.html 2>$null
  & git clean --quiet -fd -- media 2>$null
}

Set-Location $repo

if (-not $NotesDir -or -not (Test-Path $NotesDir)) {
  Write-Log 'skipped: notes folder not found (drive unplugged?)'
  exit 0
}

# Your own uncommitted changes stay yours: publish only from a clean working tree.
$changes = git status --porcelain
if ($changes) {
  Write-Log 'skipped: the repo has uncommitted changes; commit or stash them first'
  exit 0
}

try {
  Invoke-Step git @('pull', '--ff-only', '--quiet')

  $exportArgs = @('tools/export-projects.mjs', '--notes', $NotesDir)
  if ($MediaDir) { $exportArgs += @('--media', $MediaDir) }
  Invoke-Step node $exportArgs
  Invoke-Step node @('tools/build.mjs')

  $changes = git status --porcelain
  if ($changes) {
    # Only the generated files. The pre-commit hook runs the leak scan; a hit fails this step.
    Invoke-Step git (@('add', '--') + ($generated | Where-Object { Test-Path $_ }))
    Invoke-Step git @('commit', '--quiet', '-m', 'Update projects')
    Write-Log "committed: $(git log -1 --format='%h %s')"
  }

  # Push when there is anything local the remote lacks: this commit, or one an earlier run
  # could not push (no network then).
  $ahead = [int](git rev-list --count '@{u}..HEAD')
  if ($ahead -gt 0) {
    Invoke-Step git @('push', '--quiet')
    Write-Log "pushed $ahead commit(s)"
  }
}
catch {
  Write-Log "FAILED: $($_.Exception.Message)"
  Undo-Generated
  exit 1
}

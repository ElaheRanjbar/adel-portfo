$ErrorActionPreference = 'Stop'

$repoUrl = 'https://github.com/ElaheRanjbar/adel-portfo.git'
$repoRoot = $PSScriptRoot
Set-Location $repoRoot

$nodeCommand = Get-Command node -CommandType Application -ErrorAction SilentlyContinue
$nodeVersionOutput = if ($nodeCommand) { (& $nodeCommand.Source --version 2>$null).Trim() } else { '' }
$nodeVersionMatch = [regex]::Match($nodeVersionOutput, '^v?(\d+)\.(\d+)\.(\d+)')
$nodeIsSupported = $nodeVersionMatch.Success -and
  [int]$nodeVersionMatch.Groups[1].Value -eq 24 -and
  [int]$nodeVersionMatch.Groups[2].Value -ge 18

if (-not $nodeIsSupported) {
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    throw 'Node.js 24.18+ is missing and WinGet was not found. Install App Installer (WinGet), then run this script again.'
  }

  Write-Host 'Installing Node.js 24 with WinGet...'
  & $winget.Source install --id OpenJS.NodeJS.24 --exact --source winget --silent --accept-source-agreements --accept-package-agreements
  if ($LASTEXITCODE -ne 0) { throw 'WinGet could not install Node.js 24.' }

  $nodeInstallDir = Join-Path $env:ProgramFiles 'nodejs'
  $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = (@($nodeInstallDir, $machinePath, $userPath) | Where-Object { $_ }) -join ';'

  $nodeCommand = Get-Command node -CommandType Application -ErrorAction SilentlyContinue
  $nodeVersionOutput = if ($nodeCommand) { (& $nodeCommand.Source --version 2>$null).Trim() } else { '' }
  $nodeVersionMatch = [regex]::Match($nodeVersionOutput, '^v?(\d+)\.(\d+)\.(\d+)')
  if (-not ($nodeVersionMatch.Success -and [int]$nodeVersionMatch.Groups[1].Value -eq 24 -and [int]$nodeVersionMatch.Groups[2].Value -ge 18)) {
    throw 'Node.js installation finished, but Node.js 24.18+ is not available in this PowerShell session. Close and reopen PowerShell, then rerun this script.'
  }
}

Write-Host "Using Node.js $nodeVersionOutput."
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'Git was not found. Install Git for Windows and run this script again.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw 'npm was not found after installing Node.js 24. Install Node.js with npm enabled, then run this script again.'
}

$branch = (git branch --show-current).Trim()
if (-not $branch) {
  throw 'This folder is not on a Git branch. Check out the project branch first.'
}
if (@(git status --porcelain).Count -gt 0) {
  throw 'Local changes were found. Commit or stash them before updating.'
}

$apiPort = 3000
$backendEnv = Join-Path $repoRoot 'backend/.env'
if (Test-Path $backendEnv) {
  $portSetting = Select-String -Path $backendEnv -Pattern '^\s*PORT\s*=\s*(\d+)' | Select-Object -First 1
  if ($portSetting) { $apiPort = [int]$portSetting.Matches[0].Groups[1].Value }
}

# Stop the project's usual local API and Angular listeners before replacing files.
foreach ($port in (@($apiPort, 4200) | Select-Object -Unique)) {
  $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($ownerPid in ($listeners | Select-Object -ExpandProperty OwningProcess -Unique)) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid"
    if (-not $processInfo -or $processInfo.Name -notlike 'node*') {
      throw "Port $port is in use by a non-Node process (PID $ownerPid). Stop it manually, then retry."
    }
    Write-Host "Stopping the existing Node.js service on port $port (PID $ownerPid)..."
    Stop-Process -Id $ownerPid -Force
  }
}

Write-Host "Pulling the latest $branch branch from $repoUrl..."
git pull --ff-only $repoUrl $branch
if ($LASTEXITCODE -ne 0) { throw 'Git pull failed; resolve the Git error before starting the app.' }

Write-Host 'Installing frontend dependencies...'
npm ci
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }

Write-Host 'Installing backend dependencies and preserving local configuration...'
npm run setup
if ($LASTEXITCODE -ne 0) { throw 'Project setup failed.' }

Write-Host 'Starting the backend and frontend. Press Ctrl+C to stop both.'
npm run dev
if ($LASTEXITCODE -ne 0) { throw 'The frontend or backend stopped with an error.' }

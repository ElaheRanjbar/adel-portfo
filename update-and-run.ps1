$ErrorActionPreference = 'Stop'

# Project configuration
$NodeVersion = '24.18.0'
$ProjectRoot = $PSScriptRoot
$repoUrl = 'https://github.com/ElaheRanjbar/adel-portfo.git'
Write-Host "`n========== Portfolio Launcher ==========" -ForegroundColor Cyan

# 1. Check NVM
if (-not $env:NVM_HOME) {
  throw 'NVM_HOME is not configured. Configure NVM for Windows, then run this script again.'
}
if (-not (Get-Command nvm -ErrorAction SilentlyContinue)) {
  throw 'NVM was not found in PATH. Reopen PowerShell after installing NVM for Windows.'
}

$NodeHome = Join-Path $env:NVM_HOME "installs\v$NodeVersion"
$NodeExe = Join-Path $NodeHome 'node.exe'
$NpmCmd = Join-Path $NodeHome 'npm.cmd'

# 2. Install the pinned Node version when it is missing
if (-not (Test-Path $NodeExe)) {
  Write-Host "Node $NodeVersion is not installed." -ForegroundColor Yellow
  Write-Host "Installing Node $NodeVersion..."
  & nvm install $NodeVersion
  if ($LASTEXITCODE -ne 0) { throw 'Node installation failed.' }
}

if (-not (Test-Path $NodeExe)) {
  throw "Node $NodeVersion was installed, but node.exe was not found at $NodeExe. Check the NVM_HOME installation layout."
}

# 3. Switch NVM version
Write-Host "`nSwitching to Node $NodeVersion..." -ForegroundColor Cyan
& nvm use $NodeVersion
if ($LASTEXITCODE -ne 0) { throw 'NVM switch failed.' }

# 4. Force the pinned Node path for this process
$ShimPath = Join-Path $env:NVM_HOME '.nodejs'
$env:Path = "$NodeHome;$ShimPath;$env:Path"

# 5. Verify the exact Node version and npm
$ActualVersion = (& $NodeExe -v).Trim()
Write-Host "`nActive Node version: $ActualVersion" -ForegroundColor Green
if ($ActualVersion -ne "v$NodeVersion") {
  throw "Incorrect Node version. Expected v$NodeVersion; actual $ActualVersion."
}
if (-not (Test-Path $NpmCmd)) {
  throw "npm.cmd was not found in the Node installation at $NpmCmd."
}

# 6. Check project
Set-Location $ProjectRoot
if (-not (Test-Path (Join-Path $ProjectRoot 'package.json'))) {
  throw 'package.json was not found in the project root.'
}
$repoRoot = $ProjectRoot

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'Git was not found. Install Git for Windows and run this script again.'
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
& $NpmCmd ci
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }

Write-Host 'Installing backend dependencies and preserving local configuration...'
& $NpmCmd run setup
if ($LASTEXITCODE -ne 0) { throw 'Project setup failed.' }

Write-Host 'Starting the backend and frontend. Press Ctrl+C to stop both.'
& $NpmCmd run dev
if ($LASTEXITCODE -ne 0) { throw 'The frontend or backend stopped with an error.' }

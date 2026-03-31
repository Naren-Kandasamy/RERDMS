# RERDMS Startup Script — Windows PowerShell
# Usage: .\run.ps1
# Stop with Ctrl+C. To force-kill Node: Stop-Process -Name node -Force

param(
  [int]$BackendPort  = 5002,
  [int]$FrontendPort = 8080
)

$DbPath = Join-Path $PSScriptRoot "backend\db_data"

function Log  { param($m) Write-Host "[RERDMS] $m" -ForegroundColor Cyan   }
function Ok   { param($m) Write-Host "[RERDMS] $m" -ForegroundColor Green  }
function Fail { param($m) Write-Host "[RERDMS ERROR] $m" -ForegroundColor Red; exit 1 }

Log "Checking dependencies..."

# --- Fallback for common Windows MongoDB install locations ---
$MongoBin82 = "C:\Program Files\MongoDB\Server\8.2\bin"
$MongoBin70 = "C:\Program Files\MongoDB\Server\7.0\bin"
$MongoBin60 = "C:\Program Files\MongoDB\Server\6.0\bin"

if (-not (Get-Command mongod -ErrorAction SilentlyContinue)) {
    if (Test-Path $MongoBin82) { $env:PATH += ";$MongoBin82" }
    elseif (Test-Path $MongoBin70) { $env:PATH += ";$MongoBin70" }
    elseif (Test-Path $MongoBin60) { $env:PATH += ";$MongoBin60" }
}

if (-not (Get-Command node   -ErrorAction SilentlyContinue)) { Fail "Node.js not found. See REQUIREMENTS.md." }
if (-not (Get-Command mongod -ErrorAction SilentlyContinue)) { Fail "MongoDB not found. See REQUIREMENTS.md." }

if (-not (Test-Path $DbPath)) { New-Item -ItemType Directory -Path $DbPath | Out-Null }

Log "Starting MongoDB..."
# Start MongoDB in a hidden window
$mongo = Start-Process mongod -ArgumentList "--dbpath `"$DbPath`" --bind_ip 127.0.0.1" -PassThru -WindowStyle Hidden

Log "Waiting for MongoDB to be ready..."
Start-Sleep 4

Log "Installing backend dependencies..."
Push-Location (Join-Path $PSScriptRoot "backend")
npm install --silent | Out-Null

Log "Seeding database..."
node seed.js

Log "Starting backend on port $BackendPort..."
$backend = Start-Process node -ArgumentList "server.js" -PassThru -WindowStyle Hidden -RedirectStandardOutput "..\backend_output.log" -RedirectStandardError "..\backend_output.log"

Pop-Location
Push-Location (Join-Path $PSScriptRoot "frontend")

Log "Starting frontend on port $FrontendPort..."
$frontend = Start-Process npx -ArgumentList "-y http-server -p $FrontendPort" -PassThru -WindowStyle Hidden -RedirectStandardOutput "..\frontend_output.log" -RedirectStandardError "..\frontend_output.log"

Pop-Location
Start-Sleep 3

$url = "http://localhost:$FrontendPort"
Log "Opening $url ..."
Start-Process $url

Ok "────────────────────────────────────────────────"
Ok "RERDMS is RUNNING"
Ok "  Backend  → http://localhost:$BackendPort"
Ok "  Frontend → http://localhost:$FrontendPort"
Ok "  Logs     → backend_output.log / frontend_output.log"
Ok "────────────────────────────────────────────────"
Log "Press Ctrl+C to stop. Or run: Stop-Process -Name node -Force"

# Keep the script alive
try { 
    $backend.WaitForExit()
} catch {
    # Silence errors if already stopped
}

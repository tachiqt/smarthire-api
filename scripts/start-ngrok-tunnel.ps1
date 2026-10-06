# Start ngrok tunnel to the Next.js frontend (port 3000).
# Requires backend on :5000 and frontend on :3000 with ngrok env vars.
#
# Usage (from SmartJob repo root):
#   .\scripts\start-ngrok-tunnel.ps1

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$configPath = Join-Path $repoRoot "ngrok.yml"
$domain = "darn-rerun-scooter.ngrok-free.dev"
$publicUrl = "https://$domain"

Write-Host ""
Write-Host "SmartHire Hub — ngrok static tunnel" -ForegroundColor Cyan
Write-Host "Public URL: $publicUrl" -ForegroundColor Green
Write-Host ""

function Test-PortListening([int]$Port) {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  return [bool]$conn
}

if (-not (Test-PortListening 5000)) {
  Write-Host "Backend not listening on port 5000." -ForegroundColor Yellow
  Write-Host "  cd SmartJob; npm start" -ForegroundColor Gray
}

if (-not (Test-PortListening 3000)) {
  Write-Host "Frontend not listening on port 3000." -ForegroundColor Yellow
  Write-Host "  cd IntelliHire-Client; npm run build:ngrok; npm run start:ngrok" -ForegroundColor Gray
  Write-Host ""
}

Write-Host "Starting ngrok (Ctrl+C to stop)..." -ForegroundColor Cyan
Write-Host ""

$globalConfig = Join-Path $env:LOCALAPPDATA 'ngrok\ngrok.yml'
if (Test-Path $globalConfig) {
  & ngrok start smarthire --config $globalConfig --config $configPath
} else {
  & ngrok start smarthire --config $configPath
}

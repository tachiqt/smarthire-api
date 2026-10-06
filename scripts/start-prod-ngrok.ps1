$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

Write-Host ""
Write-Host "SmartHire Hub — production + ngrok" -ForegroundColor Cyan
Write-Host "Public URL: https://darn-rerun-scooter.ngrok-free.dev" -ForegroundColor Green
Write-Host ""

Set-Location $repoRoot
Write-Host "Starting backend (production)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  '-NoExit',
  '-NoProfile',
  '-Command',
  "Set-Location '$repoRoot'; npm start"
) | Out-Null

$clientRoot = Join-Path (Split-Path -Parent $repoRoot) "IntelliHire-Client"
Write-Host "Building frontend (production + ngrok)..." -ForegroundColor Cyan
Set-Location $clientRoot
& npm run build:ngrok
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Starting frontend (production)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  '-NoExit',
  '-NoProfile',
  '-Command',
  "Set-Location '$clientRoot'; npm run start:ngrok"
) | Out-Null

Set-Location $repoRoot
Start-Sleep -Seconds 3
Write-Host "Starting ngrok tunnel..." -ForegroundColor Cyan
& "$repoRoot\scripts\start-ngrok-tunnel.ps1"

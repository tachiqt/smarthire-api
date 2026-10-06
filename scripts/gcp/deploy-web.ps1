<#
.SYNOPSIS
  Build, push, and deploy SmartHire Next.js frontend to Cloud Run.
.EXAMPLE
  .\scripts\gcp\deploy-web.ps1 -ProjectId my-proj -ApiUrl https://smarthire-api-xxx.run.app -ClientRoot "..\IntelliHire-Client"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,
  [Parameter(Mandatory = $true)]
  [string]$ApiUrl,
  [string]$AppUrl = '',
  [string]$Region = 'asia-southeast1',
  [string]$RepoName = 'smarthire',
  [string]$ServiceName = 'smarthire-web',
  [string]$ImageTag = 'latest',
  [string]$ClientRoot = ''
)

$ErrorActionPreference = 'Stop'

if (-not $ClientRoot) {
  $smartJobRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
  $ClientRoot = Join-Path (Split-Path -Parent $smartJobRoot) 'IntelliHire-Client'
}

if (-not (Test-Path (Join-Path $ClientRoot 'Dockerfile'))) {
  throw "Client Dockerfile not found at $ClientRoot"
}

$apiTrim = $ApiUrl.TrimEnd('/')
$apiPublic = "$apiTrim/api"

gcloud config set project $ProjectId | Out-Null
gcloud auth configure-docker "$Region-docker.pkg.dev" --quiet | Out-Null

$image = "$Region-docker.pkg.dev/$ProjectId/$RepoName/${ServiceName}:$ImageTag"

Write-Host "Building web image from $ClientRoot ..." -ForegroundColor Cyan
Write-Host "  NEXT_PUBLIC_API_URL=$apiPublic" -ForegroundColor Gray

# App URL may be unknown on first deploy; use placeholder then rebuild if needed
$appForBuild = if ($AppUrl) { $AppUrl.TrimEnd('/') } else { 'https://placeholder.local' }

docker build `
  --build-arg "NEXT_PUBLIC_API_URL=$apiPublic" `
  --build-arg "NEXT_PUBLIC_API_BASE_URL=$apiTrim" `
  --build-arg "NEXT_PUBLIC_APP_URL=$appForBuild" `
  --build-arg "BACKEND_URL=$apiTrim" `
  -t $image `
  $ClientRoot

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Pushing image ..." -ForegroundColor Cyan
docker push $image
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Deploying Cloud Run service $ServiceName ..." -ForegroundColor Cyan
gcloud run deploy $ServiceName `
  --image=$image `
  --region=$Region `
  --platform=managed `
  --allow-unauthenticated `
  --port=3000 `
  --memory=1Gi `
  --cpu=1 `
  --timeout=300 `
  --max-instances=5 `
  --set-env-vars="NODE_ENV=production" `
  --quiet

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$url = gcloud run services describe $ServiceName --region=$Region --format='value(status.url)'
Write-Host ""
Write-Host "Web deployed: $url" -ForegroundColor Green

if (-not $AppUrl -or $AppUrl -match 'placeholder') {
  Write-Host "Rebuilding with real NEXT_PUBLIC_APP_URL=$url ..." -ForegroundColor Yellow
  docker build `
    --build-arg "NEXT_PUBLIC_API_URL=$apiPublic" `
    --build-arg "NEXT_PUBLIC_API_BASE_URL=$apiTrim" `
    --build-arg "NEXT_PUBLIC_APP_URL=$url" `
    --build-arg "BACKEND_URL=$apiTrim" `
    -t $image `
    $ClientRoot
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  docker push $image
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  gcloud run deploy $ServiceName `
    --image=$image `
    --region=$Region `
    --platform=managed `
    --allow-unauthenticated `
    --port=3000 `
    --memory=1Gi `
    --cpu=1 `
    --timeout=300 `
    --max-instances=5 `
    --set-env-vars="NODE_ENV=production" `
    --quiet
  $url = gcloud run services describe $ServiceName --region=$Region --format='value(status.url)'
  Write-Host "Web redeployed: $url" -ForegroundColor Green
}

Write-Host "Next: redeploy API with -FrontendUrl $url" -ForegroundColor Yellow
Write-Host "  .\scripts\gcp\deploy-api.ps1 -ProjectId $ProjectId -FrontendUrl $url" -ForegroundColor Yellow

<#
.SYNOPSIS
  Build, push, and deploy SmartHire API to Cloud Run.
.EXAMPLE
  .\scripts\gcp\deploy-api.ps1 -ProjectId my-proj -FrontendUrl https://smarthire-web-xxx.run.app
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,
  [string]$Region = 'asia-southeast1',
  [string]$RepoName = 'smarthire',
  [string]$ServiceName = 'smarthire-api',
  [string]$ImageTag = 'latest',
  [string]$FrontendUrl = 'https://localhost:3000',
  [string]$GcsBucket = 'smarthire-hub-media-0c52cd6b',
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'

if (-not $RepoRoot) {
  $RepoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
}

$image = "$Region-docker.pkg.dev/$ProjectId/$RepoName/${ServiceName}:$ImageTag"

Write-Host "Project: $ProjectId" -ForegroundColor Cyan
Write-Host "Image:   $image" -ForegroundColor Cyan
Write-Host "Frontend CORS/CLIENT_URL: $FrontendUrl" -ForegroundColor Cyan

gcloud config set project $ProjectId | Out-Null
gcloud auth configure-docker "$Region-docker.pkg.dev" --quiet | Out-Null

Write-Host "Building API image ..." -ForegroundColor Cyan
docker build -t $image $RepoRoot
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Pushing image ..." -ForegroundColor Cyan
docker push $image
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$frontendTrim = $FrontendUrl.TrimEnd('/')

# Secrets: envVar=secret:version
$secretCandidates = @(
  'MONGODB_URI=MONGODB_URI:latest',
  'JWT_SECRET=JWT_SECRET:latest',
  'OPENAI_API_KEY=OPENAI_API_KEY:latest',
  'EMAIL_USER=EMAIL_USER:latest',
  'EMAIL_PASS=EMAIL_PASS:latest',
  'EMAIL_FROM=EMAIL_FROM:latest'
)
$secretPairs = ($secretCandidates | Where-Object {
  $secretName = ($_ -split '=', 2)[1] -replace ':.*$', ''
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  gcloud secrets describe $secretName 2>$null | Out-Null
  $ok = ($LASTEXITCODE -eq 0)
  $ErrorActionPreference = $prevEap
  $ok
}) -join ','

$envVars = "NODE_ENV=production,EMAIL_HOST=smtp.gmail.com,EMAIL_PORT=587,OPENAI_MODEL=gpt-4o-mini,RATE_LIMIT_ENABLED=true,CLIENT_URL=$frontendTrim,FRONTEND_URL=$frontendTrim,CORS_ORIGINS=$frontendTrim,GCS_BUCKET=$GcsBucket"
if ($env:GOOGLE_CLIENT_ID) {
  $envVars += ",GOOGLE_CLIENT_ID=$($env:GOOGLE_CLIENT_ID)"
}

Write-Host "Deploying Cloud Run service $ServiceName ..." -ForegroundColor Cyan
gcloud run deploy $ServiceName `
  --image=$image `
  --region=$Region `
  --platform=managed `
  --allow-unauthenticated `
  --port=5000 `
  --memory=1Gi `
  --cpu=1 `
  --timeout=300 `
  --max-instances=5 `
  --set-env-vars=$envVars `
  --set-secrets=$secretPairs `
  --quiet

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$url = gcloud run services describe $ServiceName --region=$Region --format='value(status.url)'
Write-Host ""
Write-Host "API deployed: $url" -ForegroundColor Green
Write-Host "Health:       $url/" -ForegroundColor Green
Write-Host "Next: deploy web with -ApiUrl $url then redeploy API with -FrontendUrl <web-url>" -ForegroundColor Yellow

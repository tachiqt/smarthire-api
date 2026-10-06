<#
.SYNOPSIS
  Enable GCP APIs and create Artifact Registry repo for SmartHire Hub.
.EXAMPLE
  .\scripts\gcp\setup-gcp.ps1 -ProjectId my-gcp-project
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,
  [string]$Region = 'asia-southeast1',
  [string]$RepoName = 'smarthire'
)

$ErrorActionPreference = 'Stop'

Write-Host "Setting project $ProjectId ..." -ForegroundColor Cyan
gcloud config set project $ProjectId | Out-Host

Write-Host "Enabling APIs ..." -ForegroundColor Cyan
gcloud services enable `
  run.googleapis.com `
  artifactregistry.googleapis.com `
  secretmanager.googleapis.com `
  cloudbuild.googleapis.com `
  iam.googleapis.com | Out-Host

$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
gcloud artifacts repositories describe $RepoName --location=$Region 2>$null | Out-Null
$repoMissing = ($LASTEXITCODE -ne 0)
$ErrorActionPreference = $prevEap

if ($repoMissing) {
  Write-Host "Creating Artifact Registry repo '$RepoName' in $Region ..." -ForegroundColor Cyan
  gcloud artifacts repositories create $RepoName `
    --repository-format=docker `
    --location=$Region `
    --description='SmartHire Hub container images' | Out-Host
} else {
  Write-Host "Artifact Registry repo '$RepoName' already exists." -ForegroundColor Green
}

Write-Host ""
Write-Host "Next:" -ForegroundColor Yellow
Write-Host "  1. Create secrets (see Document/GCP_DEPLOY.md section 4)"
Write-Host "  2. .\scripts\gcp\grant-secret-access.ps1 -ProjectId $ProjectId"
Write-Host "  3. .\scripts\gcp\deploy-api.ps1 -ProjectId $ProjectId"
Write-Host "  4. .\scripts\gcp\deploy-web.ps1 -ProjectId $ProjectId -ApiUrl https://YOUR_API.run.app"

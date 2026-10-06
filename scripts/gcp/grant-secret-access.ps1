<#
.SYNOPSIS
  Grant Cloud Run default compute SA access to SmartHire secrets.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,
  [string[]]$SecretNames = @(
    'MONGODB_URI',
    'JWT_SECRET',
    'OPENAI_API_KEY',
    'EMAIL_USER',
    'EMAIL_PASS',
    'EMAIL_FROM'
  )
)

$ErrorActionPreference = 'Stop'
gcloud config set project $ProjectId | Out-Null

$projectNumber = gcloud projects describe $ProjectId --format='value(projectNumber)'
$member = "serviceAccount:${projectNumber}-compute@developer.gserviceaccount.com"

Write-Host "Granting secretAccessor to $member ..." -ForegroundColor Cyan
foreach ($name in $SecretNames) {
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  gcloud secrets describe $name 2>$null | Out-Null
  $missing = ($LASTEXITCODE -ne 0)
  $ErrorActionPreference = $prevEap
  if ($missing) {
    Write-Host "  SKIP $name (secret not created yet)" -ForegroundColor Yellow
    continue
  }
  gcloud secrets add-iam-policy-binding $name `
    --member=$member `
    --role='roles/secretmanager.secretAccessor' `
    --quiet | Out-Null
  Write-Host "  OK $name" -ForegroundColor Green
}

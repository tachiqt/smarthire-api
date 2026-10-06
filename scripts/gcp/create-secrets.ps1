<#
.SYNOPSIS
  Create or update Secret Manager secrets used by smarthire-api.
  Pass values via parameters or you will be prompted (SecureString for passwords).
.EXAMPLE
  .\scripts\gcp\create-secrets.ps1 -ProjectId my-proj -MongoUri "mongodb+srv://..." -JwtSecret "..." ...
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,
  [string]$MongoUri = '',
  [string]$JwtSecret = '',
  [string]$OpenAiKey = '',
  [string]$EmailUser = '',
  [string]$EmailPass = '',
  [string]$EmailFrom = '',
  [string]$R2AccountId = '',
  [string]$R2AccessKeyId = '',
  [string]$R2SecretAccessKey = '',
  [string]$R2Bucket = '',
  [string]$R2PublicUrl = ''
)

$ErrorActionPreference = 'Stop'
gcloud config set project $ProjectId | Out-Null

function Set-Secret([string]$Name, [string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) {
    Write-Host "SKIP $Name (empty)" -ForegroundColor Yellow
    return
  }
  $tmpPath = Join-Path $env:TEMP ("smarthire-secret-" + [guid]::NewGuid().ToString() + ".txt")
  try {
    [System.IO.File]::WriteAllText($tmpPath, $Value.Trim())
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    gcloud secrets describe $Name 2>$null | Out-Null
    $missing = ($LASTEXITCODE -ne 0)
    $ErrorActionPreference = $prevEap
    if (-not $missing) {
      gcloud secrets versions add $Name --data-file="$tmpPath"
      if ($LASTEXITCODE -ne 0) { throw "Failed to add version for $Name" }
      Write-Host "UPDATED $Name" -ForegroundColor Green
    } else {
      gcloud secrets create $Name --data-file="$tmpPath"
      if ($LASTEXITCODE -ne 0) { throw "Failed to create $Name" }
      Write-Host "CREATED $Name" -ForegroundColor Green
    }
  } finally {
    Remove-Item $tmpPath -Force -ErrorAction SilentlyContinue
  }
}

# Only prompt when running interactively and values were not passed.
$canPrompt = [Environment]::UserInteractive -and -not [Console]::IsInputRedirected
if ($canPrompt) {
  if (-not $MongoUri) { $MongoUri = Read-Host 'MONGODB_URI' }
  if (-not $JwtSecret) { $JwtSecret = Read-Host 'JWT_SECRET' }
  if (-not $OpenAiKey) { $OpenAiKey = Read-Host 'OPENAI_API_KEY' }
  if (-not $EmailUser) { $EmailUser = Read-Host 'EMAIL_USER (Gmail)' }
  if (-not $EmailPass) {
    $sec = Read-Host 'EMAIL_PASS (Gmail App Password)' -AsSecureString
    $EmailPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
      [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    )
  }
  if (-not $EmailFrom) { $EmailFrom = Read-Host 'EMAIL_FROM' }
  if (-not $R2AccountId) { $R2AccountId = Read-Host 'R2_ACCOUNT_ID (optional Enter to skip)' }
  if ($R2AccountId) {
    if (-not $R2AccessKeyId) { $R2AccessKeyId = Read-Host 'R2_ACCESS_KEY_ID' }
    if (-not $R2SecretAccessKey) { $R2SecretAccessKey = Read-Host 'R2_SECRET_ACCESS_KEY' }
    if (-not $R2Bucket) { $R2Bucket = Read-Host 'R2_BUCKET' }
    if (-not $R2PublicUrl) { $R2PublicUrl = Read-Host 'R2_PUBLIC_URL (optional Enter to skip)' }
  }
}

Set-Secret 'MONGODB_URI' $MongoUri
Set-Secret 'JWT_SECRET' $JwtSecret
Set-Secret 'OPENAI_API_KEY' $OpenAiKey
Set-Secret 'EMAIL_USER' $EmailUser
Set-Secret 'EMAIL_PASS' $EmailPass
Set-Secret 'EMAIL_FROM' $EmailFrom
Set-Secret 'R2_ACCOUNT_ID' $R2AccountId
Set-Secret 'R2_ACCESS_KEY_ID' $R2AccessKeyId
Set-Secret 'R2_SECRET_ACCESS_KEY' $R2SecretAccessKey
Set-Secret 'R2_BUCKET' $R2Bucket
Set-Secret 'R2_PUBLIC_URL' $R2PublicUrl

Write-Host ""
Write-Host "Run: .\scripts\gcp\grant-secret-access.ps1 -ProjectId $ProjectId" -ForegroundColor Yellow

# Build the frontend and publish it to the Amplify app (manual deploys, no Git connection).
# Run from the repo root after `aws login`:  .\infra\deploy-frontend.ps1
# The API URL is baked in at build time (Vite), so it is passed in here, not read from Amplify.
param(
    [string]$AppId = "d22u2xny2qmsek",
    [string]$Branch = "main",
    [string]$Region = "ap-southeast-2",
    [string]$ApiUrl = "https://hnrvrtm7gg.execute-api.ap-southeast-2.amazonaws.com"
)
$ErrorActionPreference = "Stop"

# 1. Build with the live API (overrides frontend/.env.local for this build only)
$env:VITE_API_URL = $ApiUrl.TrimEnd("/")
$env:VITE_USE_MOCKS = "false"
Push-Location frontend
try {
    npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed. EPERM means a running 'npm run dev' or test holds node_modules: stop it and retry." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
} finally {
    Pop-Location
    Remove-Item Env:VITE_API_URL, Env:VITE_USE_MOCKS -ErrorAction SilentlyContinue
}

# 2. Zip the CONTENTS of dist (index.html at the top of the zip, not inside a folder)
$zip = Join-Path $env:TEMP "shaadi-frontend.zip"
if (Test-Path $zip) { Remove-Item $zip }
# Not Compress-Archive: on Windows PowerShell 5.1 it writes '\' into entry names, Amplify
# stores 'assets\index.js' literally and /assets/index.js returns 404 (blank site).
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$dist = (Resolve-Path frontend\dist).Path
$archive = [System.IO.Compression.ZipFile]::Open($zip, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    Get-ChildItem $dist -Recurse -File | ForEach-Object {
        $name = $_.FullName.Substring($dist.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $name) | Out-Null
    }
} finally { $archive.Dispose() }
$archive = [System.IO.Compression.ZipFile]::OpenRead($zip)
try {
    $bad = @($archive.Entries | Where-Object { $_.FullName.Contains('\') })
    if ($bad.Count -gt 0) { throw "Zip has backslash paths, e.g. $($bad[0].FullName). Not uploading." }
    Write-Host "Zip OK: $($archive.Entries.Count) files, forward-slash paths"
} finally { $archive.Dispose() }

# 3. Upload and publish
$d = aws amplify create-deployment --app-id $AppId --branch-name $Branch --region $Region --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "create-deployment failed (run aws login?)" }
Invoke-WebRequest -Method Put -Uri $d.zipUploadUrl -InFile $zip -ContentType "application/zip" -UseBasicParsing | Out-Null
aws amplify start-deployment --app-id $AppId --branch-name $Branch --job-id $d.jobId --region $Region --output json | Out-Null
if ($LASTEXITCODE -ne 0) { throw "start-deployment failed" }

# 4. Wait for it
do {
    Start-Sleep -Seconds 5
    $status = aws amplify get-job --app-id $AppId --branch-name $Branch --job-id $d.jobId --region $Region `
        --query "job.summary.status" --output text
} while ($status -in @("PENDING", "PROVISIONING", "RUNNING"))
Remove-Item $zip
if ($status -ne "SUCCEED") { throw "Amplify deployment $($d.jobId) ended with $status" }
Write-Host "Published job $($d.jobId): https://$Branch.$AppId.amplifyapp.com" -ForegroundColor Green

# Run from the repo root: .\infra\build.ps1
# Copies the data the Lambdas need, then builds without containers (abstract 8.1).
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force backend\handlers\_data\halls | Out-Null
Copy-Item data\sample_wedding.csv backend\handlers\_data\
Copy-Item data\late_family_sharma.json backend\handlers\_data\
Copy-Item data\halls\*.json backend\handlers\_data\halls\
# sam logs progress to stderr; in Windows PowerShell 5.1 that would trip "Stop", so check the exit code instead.
$ErrorActionPreference = "Continue"
sam build -t infra\template.yaml
if ($LASTEXITCODE -ne 0) { throw "sam build failed" }

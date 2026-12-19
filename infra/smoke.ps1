# API smoke tests (docs/TEST_PLAN.md §7). Run from the repo root after a deploy:
#   .\infra\smoke.ps1 -Api https://<api-id>.execute-api.ap-southeast-2.amazonaws.com [-Origin https://main.xxx.amplifyapp.com]
param(
    [Parameter(Mandatory = $true)][string]$Api,
    [string]$Origin = "http://localhost:5173",
    [string]$Hall = "lawn_tent"
)
$ErrorActionPreference = "Stop"
$Api = $Api.TrimEnd("/")
$json = "application/json"
$failed = 0

function Get-Plan($r) {
    # Unwrap a Step Functions envelope, or pass a plain plan through (8.3 fallback)
    if ($r.PSObject.Properties.Name -contains "executionArn") {
        if ($r.status -ne "SUCCEEDED") { throw "Workflow $($r.status): $($r.error) $($r.cause)" }
        return $r.output | ConvertFrom-Json
    }
    return $r
}
function Check($id, $ok, $msg) {
    if ($ok) { Write-Host "PASS $id  $msg" -ForegroundColor Green }
    else { Write-Host "FAIL $id  $msg" -ForegroundColor Red; $script:failed++ }
}
function Get-Status($block) {
    try { & $block | Out-Null; return 200 } catch { return [int]$_.Exception.Response.StatusCode }
}

# API-01 create from sample
$w = Invoke-RestMethod -Method Post -Uri "$Api/weddings" -ContentType $json -Body (@{ hallId = $Hall; sample = $true } | ConvertTo-Json)
$wid = $w.weddingId
Check "API-01" ($wid -match '^w_[a-z0-9]+$') "weddingId $wid"

# API-02 bad rows -> 400
$bad = @{ hallId = $Hall; guests = @(@{ guest_id = "X1"; name = ""; family_group = ""; side = "B"; age_group = "adult"; wheelchair = "no"; keep_apart_with = ""; rsvp = "yes" }) } | ConvertTo-Json -Depth 5
Check "API-02" ((Get-Status { Invoke-RestMethod -Method Post -Uri "$Api/weddings" -ContentType $json -Body $bad }) -eq 400) "bad rows rejected"

# API-03 solve (timed)
$t = Measure-Command { $plan = Get-Plan (Invoke-RestMethod -Method Post -Uri "$Api/solve" -ContentType $json -Body (@{ weddingId = $wid } | ConvertTo-Json)) }
Check "API-03" ($plan.score.hardBreaks -eq 0 -or $plan.conflicts.Count -gt 0) ("hardBreaks={0} soft={1} in {2:N1}s" -f $plan.score.hardBreaks, $plan.score.soft, $t.TotalSeconds)

# API-06 latest plan, API-07 explain, API-08 seat
$latest = Invoke-RestMethod "$Api/plan/$wid"
Check "API-06" ($latest.version -eq $plan.version) "version $($latest.version)"
$ex = Invoke-RestMethod "$Api/explain/$wid/G001"
Check "API-07" ($ex.reasons.Count -gt 0) ($ex.reasons -join " | ")
# ForEach unrolls the array: Windows PowerShell 5.1 emits a JSON array as ONE object
$seat = @(Invoke-RestMethod "$Api/seat/${wid}?name=sharma" | ForEach-Object { $_ })
$fieldsOk = ($seat | ForEach-Object { ($_.PSObject.Properties.Name | Sort-Object) -join "," } | Select-Object -Unique) -eq "name,tableId"
Check "API-08" ($seat.Count -gt 0 -and $seat.Count -le 10 -and $fieldsOk) "$($seat.Count) matches, fields name,tableId"

# API-09 plain-words rule (P2): the sample's feuding uncles
$pr = Invoke-RestMethod -Method Post -Uri "$Api/parse-rule" -ContentType $json -Body (@{weddingId = $wid; text = "Keep Raju Verma away from Mohan Verma"} | ConvertTo-Json)
Check "API-09" ($pr.rule.type -eq "keep_apart" -and ($pr.rule.guestIds -join ",") -eq "G002,G117") "$($pr.rule.type) $($pr.rule.guestIds -join ',')"

# API-04 late RSVP
$family = Get-Content data\late_family_sharma.json -Raw | ConvertFrom-Json
$family | Add-Member -NotePropertyName weddingId -NotePropertyValue $wid
$plan2 = Get-Plan (Invoke-RestMethod -Method Post -Uri "$Api/rsvp" -ContentType $json -Body ($family | ConvertTo-Json -Depth 5))
$capped = @($plan2.conflicts | Where-Object { $_.rule -eq "rsvp_move_cap" }).Count -gt 0
Check "API-04" ($plan2.moved.Count -le 5) ("moved {0}, version {1}{2}" -f $plan2.moved.Count, $plan2.version, $(if ($capped) { " (family not seated: " + $plan2.conflicts[0].suggestedFix + ")" } else { "" }))

# API-05 lock then unlock
$gid = "G001"; $tid = $plan2.assignments.$gid
$locked = Invoke-RestMethod -Method Post -Uri "$Api/lock" -ContentType $json -Body (@{ weddingId = $wid; guestId = $gid; tableId = $tid } | ConvertTo-Json)
$unlocked = Invoke-RestMethod -Method Post -Uri "$Api/lock" -ContentType $json -Body (@{ weddingId = $wid; guestId = $gid; tableId = $null } | ConvertTo-Json)
Check "API-05" (($locked.locked -contains $gid) -and -not ($unlocked.locked -contains $gid)) "pinned and unpinned $gid at $tid"

# API-10 CORS preflight
$pre = curl.exe -s -i -X OPTIONS "$Api/solve" -H "Origin: $Origin" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type"
Check "API-10" ($pre -match "(?i)access-control-allow-origin:\s*$([regex]::Escape($Origin))") "preflight from $Origin"

# API-11 unknown wedding -> JSON 404
Check "API-11" ((Get-Status { Invoke-RestMethod "$Api/plan/w_doesnotexist" }) -eq 404) "unknown wedding"

Write-Host ""
if ($failed) { Write-Host "$failed check(s) failed. Wedding: $wid" -ForegroundColor Red; exit 1 }
Write-Host "All checks passed. Wedding: $wid" -ForegroundColor Green

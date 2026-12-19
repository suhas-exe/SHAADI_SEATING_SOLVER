# Test Plan

**Product:** Shaadi Seating Solver · **Last updated:** 17 Dec 2026
**Traces to:** [`SRS.md` §7](SRS.md#7-traceability-matrix). Every test ID below appears there.

---

## 1. Strategy

"One feature that works beats five that almost do." Tests come in the order the code does: rule unit tests on tiny cases **before** scaling the solver to 400 guests, then handler tests, then the live API, then the UI, then the full demo flow three times.

| Level | Prefix | Owner | Tool | When it runs |
|---|---|---|---|---|
| Unit (rules, warmth, import, scoring) | `UT-` | B | pytest | Every commit on `lane-b-solver` |
| Solver system | `ST-` | B | pytest (marked `slow` for the 400-guest runs) | Before each solver PR |
| Handler | `HT-` | A | pytest with fake event dicts; DynamoDB calls stubbed | Before each backend PR |
| Step Functions | `SF-` | A | AWS console / CLI against the deployed stack | After each deploy |
| API smoke | `API-` | A | PowerShell `Invoke-RestMethod` | After each deploy; at Fri 2 PM and 9 PM |
| Frontend | `FE-` | C | Vitest for `lib/` + manual checklist in mock mode | Before each frontend PR |
| End to end | `E2E-` | All | Manual checklist on the Amplify URL | Fri 9 PM; Sat afternoon ×3 |
| Mobile | `MOB-` | C | Real phone | Saturday |

**Entry/exit by checkpoint**

| Checkpoint | Must pass |
|---|---|
| Thu evening | Lint configs run clean on the empty repo; sample CSV + 3 halls committed |
| Fri 2 PM | All `UT-*`; `ST-SOLVE-01`, `-02`, `-08`; `API-01`, `API-03` |
| Fri 9 PM | All P0 `ST-*`, `HT-*`, `SF-01/02`, `API-01…08`, `API-10`; `E2E-01…05` on the live URL |
| Sat 12:00 freeze | Everything P0 + P1 that's built; `MOB-01` |
| Sat afternoon | Full `E2E-*` checklist passes **3 times from scratch** |

## 2. Test fixtures

**Tiny hall `tests/fixtures/tiny_hall.json`** (width 200, height 100):

| Table | x, y | Seats | Accessible | Note |
|---|---|---|---|---|
| T1 | 50, 50 | 4 | true | Next to the heater at (40, 50): warmth 1.0, left half (bride) |
| T2 | 150, 50 | 4 | false | Next to the door at (160, 95): warmth 0.0, right half (groom) |

**Tiny guests `tests/fixtures/tiny_guests.csv`** (6 guests):

| guest_id | name | family | side | age | wheelchair | keep_apart_with |
|---|---|---|---|---|---|---|
| G1 | Dadi Mehta | MEHTA | bride | elderly | no | |
| G2 | Ravi Mehta | MEHTA | bride | adult | no | G5 |
| G3 | Chhotu Mehta | MEHTA | bride | child | no | |
| G4 | Anil Rao | RAO | groom | adult | yes | |
| G5 | Vikram Rao | RAO | groom | adult | no | G2 |
| G6 | Priya Rao | RAO | groom | adult | no | |

Each rule test builds an assignment by hand and checks the penalty exactly.

## 3. Unit tests (lane B)

### 3.1 Rules (one per rule, on the tiny fixtures)

| ID | Rule | Case | Expected |
|---|---|---|---|
| UT-RULE-01 | Capacity | 5 guests at T1 (4 seats) | `hardBreaks = 1`, penalty 1000; 4 guests → 0 |
| UT-RULE-02 | Keep apart | G2 and G5 both at T1 | 1 break (the pair listed both ways still counts once); apart → 0 |
| UT-RULE-03 | Wheelchair | G4 at T2 | 1 break; G4 at T1 → 0 |
| UT-RULE-04 | Child with family adult | G3 at T2, G1 and G2 at T1 | 1 break; G3 at T1 → 0; G3 with only G1 (elderly) → 0 (OQ-13) |
| UT-RULE-05 | Family together | MEHTA split 2/1 | soft 10; all at one table → 0 |
| UT-RULE-06 | Elderly warm | G1 at T2 (warmth 0.0) | soft 20.0; at T1 (1.0) → 0.0 |
| UT-RULE-07 | Sides | G2 (bride) at T2 (right half) | soft 2; at T1 → 0 |
| UT-RULE-08 | Move cost | previous plan + 2 existing guests moved | soft 30; a 6th move is rejected by the cap |

### 3.2 Warmth and scoring

| ID | Case | Expected |
|---|---|---|
| UT-WARM-01 | `compute_warmth` on the tiny hall and on all 3 real halls | T1 = 1.0, T2 = 0.0 on the tiny hall; all values in [0, 1]; a hall where all raw values are equal → 0.5 everywhere; no heater or no door handled |
| UT-WARM-02 | Warmth is computed once | A counter on `compute_warmth` shows 1 call per solve, not per step |
| UT-SCORE-01 | Incremental = full | On the 400-guest sample, 1,000 random moves/swaps: after each, `state.total == full_score(state).total` (to 1e-6) |

### 3.3 Import

| ID | Case | Expected |
|---|---|---|
| UT-IMP-01 | Header missing `side` and `rsvp` | Error "Missing columns: side, rsvp" |
| UT-IMP-02 | File saved by Excel with a BOM | First column read as `guest_id`, not `\ufeffguest_id` |
| UT-IMP-03 | cp1252 file with "Zoë" | Decodes after the `utf-8-sig` attempt fails; name correct |
| UT-IMP-04 | `Yes`, `Y`, `TRUE`, `1`, blank in `wheelchair` | yes, yes, yes, yes, no; `Bride` → bride |
| UT-IMP-05 | `keep_apart_with = G999` (missing) | Link ignored, warning names the row and G999 |
| UT-IMP-06 | 3 bad rows (bad side, duplicate id, blank name) | All 3 reported with row numbers (header = row 1), not only the first |
| UT-IMP-07 | Extra column `notes` | Ignored, no error |
| UT-IMP-08 | 420 seated guests, 400 seats | Precheck message "420 guests, 400 seats. Add 2 tables of 10" |
| UT-IMP-09 | Guest with `rsvp = no` | In the guest list, not in `assignments` (OQ-10) |

## 4. Solver system tests (lane B)

| ID | Case | Expected |
|---|---|---|
| ST-SOLVE-01 | 400-guest sample on each of the 3 halls | Wall time **< 10 s**; `hardBreaks = 0`; every seated guest assigned; no table over capacity |
| ST-SOLVE-02 | Same input twice (two separate processes) | Identical `assignments` and `score` (seed 42). Also check that 20,000 steps finish in ≤ 4 s locally, so the **step limit, not the time limit**, ends the run; otherwise results depend on machine speed |
| ST-SOLVE-03 | Limits | `max_steps=100` → exactly 100 steps; `time_limit=0.5` → returns within 0.6 s with the best state so far |
| ST-SOLVE-04 | Greedy only (no anneal) | All 12 wheelchair users at accessible tables; 0 capacity breaks; every child with a family adult |
| ST-SOLVE-05 | Restarts | With a stub that leaves a hard break, greedy + anneal run 3 times at most and the best attempt is returned |
| ST-SOLVE-06 | Upfront infeasibility | (a) guests > seats; (b) wheelchair users > accessible seats; (c) keep-apart between a child and their family's only adult; (d) child with no family adult → each returns a conflict with a non-empty `suggestedFix`, without solving |
| ST-SOLVE-07 | Never a silent bad plan | 50 random small inputs: whenever `hardBreaks > 0`, `conflicts` is non-empty and each conflict names a rule and a fix |
| ST-SOLVE-08 | CLI | `python -m solver data/sample_wedding.csv data/halls/lawn_tent.json` exits 0 and prints the score, time and hard breaks |
| ST-LOCK-01 | Locks under solve | Lock 10 guests to valid tables → after solve they are at the same tables |
| ST-LOCK-02 | Locks under RSVP | Locked guests never appear in `moved` and keep their tables |
| ST-RSVP-01 | Family of 6, free seats exist | `moved = []`, `hardBreaks = 0`, family at one table if one has 6 free seats |
| ST-RSVP-02 | Family of 6, hall nearly full (free seats scattered, no table with 6) | `len(moved) ≤ 5`, `hardBreaks = 0`; `moved` equals exactly the set of existing guests whose table changed |
| ST-RSVP-03 | Family of 12 into a full hall | Previous plan returned, family not seated, conflict `rsvp_move_cap` with fix "Add 1 table of 10" (OQ-14) |
| ST-RSVP-04 | Demo case: solve the sample on `lawn_tent`, then add `data/late_family_sharma.json` | `1 ≤ len(moved) ≤ 5` and `hardBreaks = 0` (if `lawn_tent` is kept roomy by team decision, expect `moved = []` and update the demo script) |
| ST-EXPL-01 | Explain on every seated sample guest | Each has ≥ 2 reasons; elderly → a warmth reason; keep-apart → "N tables away from …"; family count matches the plan ("5 of 6") |
| ST-EXPL-02 | Explain on a guest in a hand-broken plan | A reason starting "Breaks:" names the rule and the other guest |

## 5. Handler tests (lane A)

| ID | Case | Expected |
|---|---|---|
| HT-01 | Event shapes | A proxy event (`body` string) and a Step Functions event (plain dict) both parse; no `KeyError: 'body'` |
| HT-02 | Floats | Saving a plan with `soft: 142.5` succeeds: `planJson` is a string, no `TypeError: Float types are not supported` |
| HT-03 | Versions | Two saves → versions 1, 2; read-latest returns 2 (`ScanIndexForward=False, Limit=1`) |
| HT-04 | Concurrent save | A simulated `ConditionalCheckFailedException` → re-read, retry once with n+1; a second failure → 409 |
| HT-05 | Error envelope | Every 4xx/5xx body is `{error, detail?}`; an unexpected exception → 500 with the generic message, stack trace only in logs |
| HT-06 | CORS header | Every proxy response has `Access-Control-Allow-Origin` |
| HT-07 | Lock to a full table or with a hard break | 409 with a plain message; plan unchanged (OQ-7) |
| HT-08 | `{hallId, sample:true}` | Loads the bundled sample from `_data/`; 400 guests stored |
| HT-09 | `/seat` privacy | Fields are only `name`, `tableId`; `name=a` → 400; a common surname → ≤ 10 results |

## 6. Step Functions tests (lane A)

| ID | Case | Expected |
|---|---|---|
| SF-01 | `StartSyncExecution` with a valid `weddingId` | `status: SUCCEEDED`; `output` parses to a plan with every contract key |
| SF-02 | Unknown `weddingId` | `status: FAILED`; the `cause` holds "Wedding … not found."; the error appears in CloudWatch logs (level ERROR) |
| SF-03 | State payload size with a 600-guest list | Every state's input/output stays under 256 KB |

## 7. API smoke tests (lane A, PowerShell)

Use PowerShell's `Invoke-RestMethod`. In Windows PowerShell 5.1, `curl` is an alias for `Invoke-WebRequest`; use `curl.exe` if you want real curl. `Invoke-RestMethod` throws on 4xx/5xx, so read error bodies from `$_.ErrorDetails.Message`.

```powershell
$api = "https://<api-id>.execute-api.ap-southeast-2.amazonaws.com"   # stack output ApiUrl
$json = "application/json"

# Unwrap a Step Functions envelope (or pass a plain plan through)
function Get-Plan($r) { if ($r.status) { if ($r.status -ne "SUCCEEDED") { throw $r.cause }; $r.output | ConvertFrom-Json } else { $r } }

# API-01 create from sample
$w = Invoke-RestMethod -Method Post -Uri "$api/weddings" -ContentType $json -Body '{"hallId":"lawn_tent","sample":true}'
$wid = $w.weddingId

# API-03 solve (time it)
$t = Measure-Command { $r = Invoke-RestMethod -Method Post -Uri "$api/solve" -ContentType $json -Body (@{weddingId=$wid} | ConvertTo-Json) }
$plan = Get-Plan $r; "{0:N1}s" -f $t.TotalSeconds; $plan.score

# API-06 latest plan, API-07 explain, API-08 seat
Invoke-RestMethod "$api/plan/$wid" | Select-Object version, score
Invoke-RestMethod "$api/explain/$wid/G001"
Invoke-RestMethod "$api/seat/${wid}?name=sharma"   # braces needed: ? is legal in PowerShell variable names

# API-04 late RSVP
$family = Get-Content data\late_family_sharma.json -Raw | ConvertFrom-Json   # {"guests":[...]}, no weddingId
$family | Add-Member -NotePropertyName weddingId -NotePropertyValue $wid
$plan2 = Get-Plan (Invoke-RestMethod -Method Post -Uri "$api/rsvp" -ContentType $json -Body ($family | ConvertTo-Json -Depth 5))
"moved: $($plan2.moved.Count)"; $plan2.moved

# API-02 bad rows (expect 400)
try { Invoke-RestMethod -Method Post -Uri "$api/weddings" -ContentType $json -Body '{"hallId":"lawn_tent","guests":[{"guest_id":"X1","name":"","side":"B"}]}' }
catch { $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }
```

| ID | Endpoint | Expected |
|---|---|---|
| API-01 | `POST /weddings` sample | 200, `weddingId` matches `^w_[a-z0-9]+$` |
| API-02 | `POST /weddings` bad rows / missing columns / unknown hall | 400 with `error`, and `detail[]` with row numbers for bad rows |
| API-03 | `POST /solve` | Plan with `hardBreaks = 0`; total time < 30 s (target < 12 s warm) |
| API-04 | `POST /rsvp` with the demo Sharma family | `moved.Count ≤ 5`, `hardBreaks = 0`, version + 1 |
| API-05 | `POST /lock` set, then `tableId: null` | Guest in `locked` at that table; then removed from `locked` |
| API-06 | `GET /plan/{id}` | Same as the latest write; 404 for an unknown id |
| API-07 | `GET /explain/{id}/{guestId}` | `{guestId, tableId, reasons[]}`, reasons non-empty |
| API-08 | `GET /seat/{id}?name=` | Array of `{name, tableId}` only |
| API-09 | `POST /parse-rule` (P2) | `{rule}` with `type` and `guestIds`; regex fallback when Bedrock is off |
| API-10 | CORS preflight | `curl.exe -i -X OPTIONS "$api/solve" -H "Origin: <amplify-url>" -H "Access-Control-Request-Method: POST"` → `access-control-allow-origin` echoes the Amplify URL; a random origin is not allowed |
| API-11 | Unknown routes / ids | 404 with the error envelope, never an HTML or XML page |

## 8. Frontend tests (lane C)

Vitest covers `lib/warmth.ts`, `lib/rules.ts`, `lib/csv.ts` and `api/client.ts`. The rest is a manual checklist, first in mock mode, then against the live API.

| ID | Check | Expected |
|---|---|---|
| FE-01 | `VITE_USE_MOCKS=true` vs `false` | Mocks served with no network calls; with `false`, calls go to `VITE_API_URL` (never `undefined/solve`) |
| FE-02 | Upload a good CSV, a CSV with a BOM, and a CSV with 3 bad rows | Good → planner; BOM → works; bad → table of row numbers and messages |
| FE-03 | "Load sample wedding" | Planner opens with 400 guests |
| FE-04 | Hall picker and map | 3 halls; tables at the right places; warm-to-cold colours + legend; `8/10` counts; accessible icons. `lib/warmth.ts` matches the solver's warmth to 2 decimals on all 3 halls |
| FE-05 | Score card | Hard breaks (green 0 / red > 0), soft, families together, seated/total |
| FE-06 | Click a guest | Panel lists the `/explain` reasons |
| FE-07 | Late RSVP form | Banner "X guests moved, all rules met"; moved guests' tables pulse and stay outlined |
| FE-08 | `plan_conflicts.json` | Each conflict's message and suggested fix shown in plain words |
| FE-09 | Drag or "Move to table" onto a full table / breaking keep-apart | Warning appears **before** any API call; a valid move calls `/lock` and shows the pin |
| FE-10 | Seat page + QR | QR encodes `window.location.origin` + `/seat/{id}?hall=…` (not localhost when deployed); name search lists tables; tap → table highlighted on the map |
| FE-11 | Refresh `/w/{id}` | The same plan and guest names reload |
| FE-12 | Export | CSV downloads and opens in Excel with correct names (UTF-8 BOM added for Excel) |
| FE-13 | `?demo=offline` | The full planner works with no backend (network tab empty) |
| FE-14 | Deep link on Amplify | Opening `/seat/w_…` directly loads the app, not a 404 or XML error |
| FE-15 | Parse rule (P2) | The sentence shows a rule card with Confirm / Cancel; nothing is saved before Confirm |
| FE-16 | API client | Unwraps `SUCCEEDED` output; turns `FAILED` into the cause's plain message; passes a plain plan (fallback mode) through unchanged |

## 9. End-to-end demo checklist (all lanes)

Run on the **deployed Amplify URL**, in a fresh browser profile, **3 times from scratch** on Saturday afternoon. Any failure → fix or use the fallback in [`RISK_REGISTER.md`](RISK_REGISTER.md), then restart the run.

| ID | Step | Pass when |
|---|---|---|
| E2E-01 | Load the sample wedding (and once: upload `data/sample_wedding.csv`) | 400 guests loaded, no errors |
| E2E-02 | Pick "Lawn with tent" | Warm and cold zones are obvious on screen |
| E2E-03 | Solve | Tables fill in < 10 s (after warm-up); score card shows **0 rules broken** |
| E2E-04 | Click Nani; click one of the two uncles | Nani: warm-zone reason; uncle: "N tables away from …" |
| E2E-05 | Add the late Sharma family of 6 | Banner "X guests moved, all rules met" with X ≤ 5; moved guests flash |
| E2E-06 | Lock a guest, solve again; move a guest to a full table | Locked guest stays; the move warns at once |
| E2E-07 | Scan the QR with a phone, search a name | Table shown and highlighted on the map |
| E2E-08 | Refresh the page; export CSV | Plan unchanged after refresh; CSV opens in Excel |

**Results, Sat 19 Dec (A-14).** Automated with [`scripts/ui_demo_run.cjs`](../scripts/ui_demo_run.cjs), which clicks through E2E-01 to E2E-08 in a fresh headless Chrome profile on the live Amplify URL and the live API, with 17 checks.

| Run | Checks | Solve | Notes |
|---|---|---|---|
| Live 1, 2, 3 (from scratch) | 17/17 each | 1.1–1.2 s | No console errors, page errors or failed requests |
| `?demo=offline` | 16/17 + 1 skip | 0.3 s | UI-15 skipped: offline "Run solver again" replays the bundled plan (no solver in the browser), so pins aren't kept. Not used in the demo |
| API smoke (`infra/smoke.ps1`) ×2 | 11/11 each | 4.9 s cold, 1.2 s warm | API-01 to API-11 |

Covered: sample load (E2E-01); lawn tent picked (E2E-02); 0 rules broken and soft 602.4 (E2E-03); Kamla "Warm zone (warmth 0.84)" and Raju "5 tables away from Mohan Verma" (E2E-04); Sharma family, "4 guests moved. All rules still met." with "Moved from T32 …" (E2E-05); pin, then solve again keeps Kamla at T9, and a move to a full table shows "T1 is full (10/10)." with no `/lock` call (E2E-06); QR image, the seat link with `?hall=`, and the seat page at 375 px with no sideways scroll (E2E-07, browser only); a direct `/w/<id>/map` link after refresh, and the CSV export with BOM and 406 rows (E2E-08). Not covered: E2E-02's "obvious on screen" (a visual check) and E2E-07/MOB-01 with a **real phone camera**: still to do by hand.

### 9.1 Iterative test rounds on the live stack (Sat 19 Dec)

Five rounds of edge and negative tests against the deployed API and site, before the synthetic-data test. 122 automated checks plus one-off probes.

| Round | Checks | Result before fixes | Finding → fix |
|---|---|---|---|
| R1 API robustness (bad JSON, bad rows, 601 guests, unknown ids, `/seat` rules, lock, RSVP, parse-rule, CORS) | 56 | 56/56 | F1: very long names (600 × 700 chars) overflowed the DynamoDB item → 500. Now a row error: name ≤ 100, guest_id ≤ 40, family_group ≤ 60, keep_apart_with ≤ 200 characters |
| R2 Solver and data (3 halls, over capacity, wheelchair limits, child rules, 1 guest, full hall, family of 15, 43-way keep-apart, Devanagari, determinism, lock across re-solve) | 21 | 21/21 | – |
| R3 Security (XSS through names, family, `?title=` and the stored title; S3 public access; id entropy; `/seat` cap) | 13 + probes | 13/13 | F2: export cells starting with `= + - @` ran as Excel formulas → now prefixed with `'`. F3: no security headers on the site (Amplify setting) |
| R4 UI (bad and good CSVs, rooftop hall, export, back button, deep links, 375 px on every tab) | 29 | 26/29 | F4: uploaded weddings greeted guests as "Ananya & Rohan" → now "Our wedding · Reception" until edited. F5: a non-CSV file showed a parser message → plain advice |
| R5 Concurrency (40-request burst, 6 parallel pins, solve + RSVP race) | 4 | 1/4 | F6: parallel saves overwrote each other (5 pins → 1 kept). Saves now write exactly base version + 1; `/lock` re-reads and retries; a stale solve or RSVP is a 409. F7: Lambda concurrency limit 10 → 503s past 10 at once; the client now retries 429/503 for safe calls |

## 10. Mobile test

| ID | Check | Expected |
|---|---|---|
| MOB-01 | Real Android and/or iPhone: planner at < 768 px and the seat page | Side panel stacks under the map; the seat page is usable one-handed; the QR opens the deployed URL |

## 11. Defect handling

- Log bugs as GitHub issues labelled `lane-a`, `lane-b` or `lane-c`, plus `P0`/`P1`/`P2`.
- After the Sat 12:00 freeze, fix only P0 bugs; everything else waits or is cut.
- A failing P0 test at a checkpoint blocks the merge for that lane until it's fixed or a documented fallback is in place.

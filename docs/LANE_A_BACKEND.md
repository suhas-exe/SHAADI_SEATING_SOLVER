# Lane A: Backend and AWS (Prateek)

**Owner:** Prateek (Claude) · **Branch:** `lane-a-backend` · **Role:** lead, integrator, merges all PRs
**Your folders:** `infra/`, `backend/handlers/`, `amplify.yml`, root config files, `docs/` (including `docs/contract.md`)
**Don't touch:** `backend/solver/`, `scripts/`, `data/` (Suhas), `frontend/` (Jenny)

This file is everything lane A needs in one place. If it disagrees with [`contract.md`](contract.md), the contract wins. If the contract disagrees with [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md), the abstract wins.

---

## 0. Start your AI session

No copy-pasting: everything is in the repo.
1. `git pull`, then `git checkout -b lane-a-backend` (or `git checkout lane-a-backend` if it exists).
2. Open the repo folder in your AI tool and tell it: **"Read `BUILD_ABSTRACT.md` and `docs/LANE_A_BACKEND.md`. I am Prateek, I own lane A."**
3. The session can open any other file in `docs/` (for example `contract.md`) when it needs more detail.

Rules for the session:
- Windows PowerShell commands.
- Commit at each checkpoint on `lane-a-backend`; open a PR into `main`.
- **No `Co-Authored-By: Claude`**, no AI co-author line and no "Generated with" line in commits or PRs.
- No auth, no extra frameworks, free tier only, region **ap-southeast-2**.

---

## 1. What you deliver

| Deliverable | Done when |
|---|---|
| Repo config | `.gitattributes`, `.gitignore`, `pyproject.toml` committed on Thursday |
| AWS account ready | Student verification (all 3), $5 budget alert, Suhas and Jenny invited as team members in AWS Settings |
| Amplify app | "Hello" page live Thursday; real app on every merge to `main` |
| SAM stack `shaadi-seating` | HTTP API + CORS, DynamoDB `Weddings` and `Plans`, S3 bucket, all Lambdas, Step Functions Express |
| Handlers | Every route in §4 returns contract-shaped JSON and the error envelope |
| Integration | Fri 2 PM: real plan from `POST /solve`. Fri 9 PM: frontend on the live API |
| Offline demo bundle | `offline_plan.json` = `{wedding, plan, rsvpPlan, explain: {guestId: reasons}}` from a real run, handed to Jenny on Saturday morning (format: [`LANE_C_FRONTEND.md` §10](LANE_C_FRONTEND.md#10-offline-demo-mode-demooffline)) |
| README + submission | Architecture image, live URL, tag `v1.0`, form submitted **by Sun 18:00 IST** |

---

## 2. Your timeline (IST)

| ID | When | Task | Needs | Done when |
|---|---|---|---|---|
| A-01 | Thu eve | Student verification (all 3); $5 budget alert; IAM group `shaadi-team` + users `suhas`, `jenny` | — | Screenshots in chat |
| A-02 | Thu eve | Repo config (§3) + `docs/` | — | Pushed to `main` |
| A-03 | Thu eve | Run the open-questions decision in chat (§8); update `contract.md` | A-02 | ★ items decided |
| A-04 | Thu eve | Amplify app on `main`, "hello" page; note the URL | Jenny's C-01 | URL in chat |
| A-05 | Fri AM | SAM skeleton: HTTP API + CORS, tables, bucket, every handler returning **mock JSON**; deployed | A-02 | `ApiUrl` in chat |
| A-06 | Fri AM | `common.py`; real `create_wedding` with the bundled sample | A-05, B-01 | API-01 passes |
| **A-07** | **Fri 2 PM** | Suhas's solver wired into the `solve` Lambda | B-06 | `POST /solve` returns a real plan, 0 hard breaks |
| A-08 | Fri PM | Step Functions Express, sync on `/solve` + `/rsvp`. **1-hour time box**, then fallback (§9) | A-07 | SF-01, SF-02 pass |
| A-09 | Fri PM | `get_plan`, `get_wedding`, `explain`, versioned `save_plan` | A-06 | API-06, API-07 pass |
| **A-10** | **Fri 9 PM** | `VITE_API_URL` in Amplify + **redeploy**; all routes live | A-08, A-09 | API-01…08, API-10 pass; Jenny's flow works live |
| A-11 | Sat AM | `/lock`, `/seat` | A-10, B-10 | API-05, API-08 pass |
| A-12 | Sat AM | Offline demo bundle for Jenny: create the sample wedding, solve, `GET /weddings`, explain every guest, RSVP the late family; save `{wedding, plan, rsvpPlan, explain}` as `offline_plan.json`. Regenerate with `python scripts/make_offline_bundle.py` (about 5 min against the live API) | A-10 | File handed over |
| A-13 | Sat AM | `/parse-rule`, **only if everything else works** (P2). ✅ Built regex-only (ADR-008 status) | A-11 | API-09 |
| — | **Sat 12:00** | **Feature freeze** | | |
| A-14 | Sat PM | README + architecture image; run the demo flow 3 times from scratch. ✅ README and `docs/img/architecture.png` (#26); E2E ×3 live, 17/17 each (`TEST_PLAN.md` §9) | freeze | E2E checklist ×3 |
| A-15 | Sun | Final merge, tag `v1.0`, submit **by 18:00** | all | Form submitted |

---

## 3. Thursday setup

### 3.1 AWS account
1. All 3 people: **AWS Builder Center student verification**, before any code. No verification, no prize.
2. Billing → Budgets → monthly cost budget **$5**, alerts at 50% and 100%. Turn on Free Tier usage alerts.
3. IAM → user group `shaadi-team` with `ReadOnlyAccess` + `CloudWatchLogsReadOnlyAccess` → users `suhas`, `jenny` with console access and MFA. Only you deploy.
4. `aws configure set region ap-southeast-2`, `aws login` (browser sign-in, no access keys), then `aws sts get-caller-identity`.

### 3.2 Local tools
```powershell
winget install Git.Git
winget install Python.Python.3.12
winget install CoreyButler.NVMforWindows     # then: nvm install 20; nvm use 20
winget install Amazon.AWSCLI
winget install Amazon.SAM-CLI                 # restart the terminal afterwards
py -3.12 -m pip install black ruff pytest
```
Node 20 reached end-of-life in April 2026. If Vite or Amplify refuse it, use Node 22 **both** locally and in Amplify.

### 3.3 Repo config (commit `.gitattributes` first)

`.gitattributes`
```
* text=auto eol=lf
*.ps1 text eol=crlf
```

`.gitignore`
```
# secrets
.env
.env.*
!.env.example
.aws/
*.pem
# python
__pycache__/
*.pyc
.venv/
.pytest_cache/
.ruff_cache/
# sam
.aws-sam/
backend/handlers/_data/
# node
node_modules/
dist/
frontend/src/halls/
# os
Thumbs.db
.DS_Store
```

`pyproject.toml`
```toml
[tool.black]
line-length = 100
target-version = ["py312"]

[tool.ruff]
line-length = 100
target-version = "py312"

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP"]

[tool.pytest.ini_options]
testpaths = ["backend"]
pythonpath = ["backend"]
markers = ["slow: 400-guest solver runs"]
```

### 3.4 Amplify (do this before the first SAM deploy: CORS needs the URL)
Amplify → Create new app → GitHub → this repo, branch `main` → tick **"My app is a monorepo"**, root `frontend`. Commit `amplify.yml` at the repo root:

```yaml
version: 1
applications:
  - appRoot: frontend
    frontend:
      phases:
        preBuild:
          commands:
            - nvm use 20 || nvm install 20
            - npm ci
        build:
          commands:
            - npm run build
      artifacts:
        baseDirectory: dist
        files: ['**/*']
      cache:
        paths: ['node_modules/**/*']
```

**Rewrites and redirects** (for deep links like `/seat/w_123`), placed above any 404 rule:

| Source | Target | Type |
|---|---|---|
| `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>` | `/index.html` | 200 (Rewrite) |

**Environment variables:** `VITE_USE_MOCKS=true` now; at Fri 9 PM set `VITE_API_URL=<ApiUrl>` and `VITE_USE_MOCKS=false`, then **Redeploy this version**. Vite bakes env vars in at build time.

---

## 4. API you serve (frozen contract + proposed additions)

| Method + path | Body / query | Returns | Backed by |
|---|---|---|---|
| `POST /weddings` | `{hallId, guests:[...]}` or `{hallId, sample:true}` | `{weddingId}` (+ optional `warnings`, OQ-12) | `create_wedding` λ |
| `POST /solve` | `{weddingId}` | plan JSON | Step Functions (sync) |
| `POST /rsvp` | `{weddingId, guests:[...new family]}` | plan JSON with `moved` | Step Functions (sync) |
| `POST /lock` | `{weddingId, guestId, tableId or null}` | plan JSON | `lock` λ |
| `GET /plan/{weddingId}` | — | latest plan JSON | `get_plan` λ |
| `GET /explain/{weddingId}/{guestId}` | — | `{guestId, tableId, reasons:[...]}` | `explain` λ |
| `GET /seat/{weddingId}?name=` | — | `[{name, tableId}]` only | `seat` λ |
| `GET /weddings/{weddingId}` | — | `{weddingId, hallId, guests:[...]}` (agreed, OQ-3) | `get_wedding` λ |
| `POST /parse-rule` (P2) | `{weddingId, text}` | `{rule}` for confirmation | `parse_rule` λ |

All errors: `{error: "plain message", detail?: ...}` with a 4xx or 5xx status.

**Plan JSON (frozen)**
```json
{
  "weddingId": "w_ab12cd", "version": 3,
  "assignments": {"G001": "T4", "G002": "T9"},
  "locked": ["G010"],
  "score": {"hardBreaks": 0, "soft": 142.5, "familiesTogether": 57},
  "moved": ["G044", "G210"],
  "conflicts": []
}
```
Conflict item (agreed, OQ-1): `{rule, guestIds, tableId, message, suggestedFix}`.

**Guest objects in request bodies (agreed, OQ-16):** the CSV column names as keys, string values: `guest_id, name, family_group, side, age_group, wheelchair, keep_apart_with, rsvp`.

**Status codes**

| Code | When |
|---|---|
| 200 | Success, including Step Functions envelopes |
| 400 | Bad JSON, missing fields, bad rows/header, unknown `hallId`, duplicate ids, `/seat` query under 2 characters |
| 404 | Unknown wedding or guest; no plan yet ("No plan yet. Click Solve.") |
| 409 | Lock would break a hard rule; version conflict after one retry |
| 422 | Infeasible input (direct-Lambda mode only) |
| 500 | `{"error": "Something went wrong. Please try again."}`, stack trace only in CloudWatch |

**Step Functions response.** With the native sync integration, `/solve` and `/rsvp` return HTTP 200 with `{executionArn, status, output: "<plan JSON string>", error?, cause?}`. Jenny's client unwraps it. Under the direct-Lambda fallback, the same routes return the plan or the error envelope directly. Jenny's client handles both shapes, so switching needs no frontend change.

---

## 5. Handlers (`backend/handlers/`)

| Module | Trigger | Does |
|---|---|---|
| `common.py` | — | `parse_event(event)`: if `"body" in event`, `json.loads(event["body"] or "{}")`, else `event`. `ok(body, status=200)`, `err(status, message, detail=None)`: JSON + `Access-Control-Allow-Origin: ALLOWED_ORIGIN`. `UserError(status, message, detail)`. DynamoDB/S3 helpers. `new_wedding_id()` → `"w_" + 8 chars` from `secrets.choice(string.ascii_lowercase + string.digits)`. `load_hall(hall_id)` from `_data/halls/{hallId}.json` |
| `create_wedding.py` | `POST /weddings` | If `sample: true`: `solver.api.load_guests_csv("_data/sample_wedding.csv")`; else `solver.api.parse_guests(body["guests"])`. Errors → 400 with `detail` (row numbers). Unknown hall → 400. Put `Weddings` item; put `uploads/{weddingId}.json` in S3; return `{weddingId}` |
| `validate.py` | SF state 1 | Load the wedding (fail "Wedding … not found."); `mode = "rsvp" if "guests" in input else "solve"`; validate new guests (ids must not clash); `solver.api.precheck(...)`. Any conflict → raise `InfeasibleInput(message + " " + fix)`. Output `{weddingId, mode, hallId, newGuests?}` |
| `solve.py` | SF state 2 (also the fallback target) | Load guests + latest plan. `solve` mode: `solver.api.solve(guests, hall, locked=...)`. `rsvp` mode: `solver.api.rsvp(guests, hall, prev_plan, new_guests)`. Output `{weddingId, mode, hallId, newGuests?, plan}`. With `FALLBACK_INLINE=true`, it also runs check + save inline and returns the plan |
| `check_rules.py` | SF state 3 | `solver.api.score_plan(...)` from scratch; overwrite `score`; if `hardBreaks > 0` and `conflicts` empty → fill conflicts. Guarantees "never a silent bad plan" |
| `save_plan.py` | SF state 4 | Next version = latest + 1. Conditional `PutItem` (`attribute_not_exists(version)`); on clash, re-read and retry once, then fail. For RSVP, `TransactWriteItems`: new plan + guests appended to `Weddings.guestsJson`. Archive `exports/{weddingId}/v{n}.csv` to S3. Output = the plan JSON (with `weddingId`, `version`) |
| `lock.py` | `POST /lock` | `tableId` set: `solver.api.check_move(...)`; any breach → 409 with its message; else move the guest, add to `locked`, rescore with `score_plan`, save n+1. `tableId: null`: remove from `locked`, save n+1. No full re-solve (built, OQ-7) |
| `get_plan.py` | `GET /plan/{weddingId}` | Latest plan (`ScanIndexForward=False, Limit=1`); 404s as above |
| `get_wedding.py` | `GET /weddings/{weddingId}` | `{weddingId, hallId, guests}` (agreed, OQ-3) |
| `explain.py` | `GET /explain/{weddingId}/{guestId}` | `solver.api.explain(guests, hall, plan, guest_id)`; 404 for an unknown guest |
| `seat.py` | `GET /seat/{weddingId}?name=` | Case-insensitive substring on seated guests; ≥ 2 characters (else 400); ≤ 10 results; return **only** `[{name, tableId}]` (built, OQ-6) |
| `parse_rule.py` (P2) | `POST /parse-rule` | Bedrock: ask for JSON only, validate `{type: keep_apart|keep_together, guestIds, text}`; regex fallback from `solver.api.parse_rule_text` |

Rules for every handler:
- Import only `solver.api` from the solver. Never rename contract fields.
- Store plans and guest lists as **JSON strings** (`planJson`, `guestsJson`). This avoids `TypeError: Float types are not supported`.
- Inside the state machine, raise exceptions (the Catch → Fail state carries the message). Behind the HTTP API, return `err(...)`.

### 5.1 What Suhas's `solver.api` gives you

```python
from solver import api
api.load_hall(path_or_dict) -> Hall
api.parse_guests(rows: list[dict]) -> (guests, warnings, errors)    # errors: [{row, field, message}]
api.load_guests_csv(path) -> (guests, warnings, errors)
api.guests_to_rows(guests) -> list[dict]                            # normalised, for guestsJson
api.precheck(guests, hall) -> list[Conflict dict]
api.solve(guests, hall, locked: dict[str, str] | None = None, *, max_steps=20000, time_limit=8.0, seed=42) -> dict
api.rsvp(guests, hall, prev_plan: dict, new_guests, *, max_moves=5, seed=42) -> dict
api.score_plan(guests, hall, plan: dict, prev_plan: dict | None = None) -> {"score": ..., "conflicts": [...]}
api.check_move(guests, hall, plan: dict, guest_id, table_id) -> list[Conflict dict]   # hard-rule breaches only
api.explain(guests, hall, plan: dict, guest_id, prev_plan: dict | None = None) -> {"guestId", "tableId", "reasons"}
api.parse_rule_text(text, guests) -> dict | None                    # P2 regex fallback
```
`solve`/`rsvp` return `{assignments, locked, score, moved, conflicts}`; you add `weddingId` and `version`. `locked` for `solve` is built from the latest plan: `{gid: plan["assignments"][gid] for gid in plan["locked"]}`.

Until B-06 merges (Fri 2 PM), have the handlers return contract-shaped mock JSON (the same shapes as Jenny's mocks) so your deploy pipeline is proven early.

---

## 6. Storage

**`Weddings`** (PK `weddingId` S): `hallId` S, `guestsJson` S (normalised guests), `guestCount` N, `source` S (`sample`/`csv`), `warningsJson` S, `createdAt` S (ISO UTC).
**`Plans`** (PK `weddingId` S, SK `version` N): `planJson` S, `reason` S (`solve`/`rsvp`/`lock`), `createdAt` S.
- Latest: `Query(KeyConditionExpression=Key("weddingId").eq(w), ScanIndexForward=False, Limit=1)`.
- Every solve, successful RSVP and lock writes version n+1 (built, OQ-8).
- A 400-guest plan is about 30 to 60 KB (limit 400 KB). If it ever grows past that, put the JSON in S3 and store the key.

**S3:** one private bucket (block all public access, SSE-S3). Keys `uploads/{weddingId}.json` and `exports/{weddingId}/v{n}.csv`. Server-side writes only; the browser never uploads to S3.

---

## 7. Infrastructure (SAM)

Full template outline: [`DEPLOYMENT_RUNBOOK.md` §4.1](DEPLOYMENT_RUNBOOK.md#41-template-outline-infratemplateyaml). Must-haves:
- `Globals.Function`: `Runtime: python3.12` (3.11 is fine), `MemorySize: 1024`, `Timeout: 29`, `CodeUri: ../backend/`, env `WEDDINGS_TABLE`, `PLANS_TABLE`, `BUCKET`, `ALLOWED_ORIGIN`, `SOLVER_TIME_LIMIT_S=8`, `SOLVER_MAX_STEPS=20000`.
- `HttpApi.CorsConfiguration`: origins = Amplify URL + `http://localhost:5173`; methods GET/POST/OPTIONS; header `content-type`. Throttling burst 20, rate 10 (OQ-9).
- Handlers: `handlers.<module>.handler`.
- State machine `Type: EXPRESS`, `Logging.Level: ERROR`, `IncludeExecutionData: false`; each Task has `Catch: States.ALL → Fail` with `ErrorPath`/`CausePath`; retry Lambda service errors twice.
- `/solve` and `/rsvp`: `AWS::ApiGatewayV2::Integration` with `IntegrationSubtype: StepFunctions-StartSyncExecution`, `RequestParameters: {StateMachineArn, Input: $request.body}`, `PayloadFormatVersion: "1.0"`, plus a role allowing `states:StartSyncExecution`.
- **State payloads stay small** (limit 256 KB): pass `{weddingId, mode, hallId, newGuests?, plan?}`; each Lambda reads the guest list from DynamoDB.
- Least privilege: SAM policy templates per function (`DynamoDBReadPolicy`, `DynamoDBCrudPolicy`, `S3CrudPolicy`, `LambdaInvokePolicy`, `StepFunctionsExecutionPolicy`). Never `*`.

**Build and deploy** (repo root):

`infra/build.ps1`
```powershell
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force backend\handlers\_data\halls | Out-Null
Copy-Item data\sample_wedding.csv backend\handlers\_data\
Copy-Item data\halls\*.json backend\handlers\_data\halls\
sam build -t infra\template.yaml        # never --use-container
```
```powershell
.\infra\build.ps1; if ($?) { sam deploy }   # settings in samconfig.toml (stack, ap-southeast-2, AmplifyOrigin); never --guided
aws cloudformation describe-stacks --stack-name shaadi-seating --region ap-southeast-2 --query "Stacks[0].Outputs" --output table
sam logs -n SolveFunction --stack-name shaadi-seating --tail --region ap-southeast-2
```
(bash: `&&` instead of `; if ($?) {}`.) The "requirements.txt not found" warning is expected.

---

## 8. Open questions: you run this decision on Thursday

Post this list in the team chat; until a decision is made, everyone builds with the proposed default. ★ = blocks Fri 9 PM; ✅ = agreed 18 Dec (OQ-1, 3, 12, 14, 16); all the others were built as proposed (see `contract.md` §9). After deciding, update [`contract.md` §9](contract.md#9-open-questions) and remove the PROPOSED markers.

| ID | Question | Proposed default |
|---|---|---|
| OQ-1 ✅ | `conflicts[]` item shape | `{rule, guestIds, tableId, message, suggestedFix}` |
| OQ-2 | `reasons[]` shape | Strings (as frozen) |
| OQ-3 ✅ | How the UI gets guest names + `hallId` after a refresh or sample load | New `GET /weddings/{weddingId}`; the seat page gets `?hall=` from its URL |
| OQ-4 | Warmth formula | closeness = 1 − d/diagonal; raw = heater − door; min-max scaled |
| OQ-5 | Halves | Bride = left, groom = right |
| OQ-6 | `/seat` rules | Substring, ≥ 2 chars, ≤ 10 results |
| OQ-7 | `/lock` | Move without re-solve; 409 on a hard break; `null` unlocks |
| OQ-8 | Versions | Every solve / RSVP / lock = n+1 |
| OQ-9 | Throttling | Burst 20, rate 10 req/s |
| OQ-10 | Who is seated | `yes` + `late`; `no` kept, not seated |
| OQ-11 | Hall ids | `lawn_tent`, `banquet_hall`, `rooftop_terrace` |
| OQ-12 ✅ | Import feedback | Agreed: header = row 1; errors and `warnings[]` are `{row, field, message}`, wording in contract §3.3 |
| OQ-13 | Elderly counts as "an adult of their family" | Yes |
| OQ-14 ✅ | RSVP that can't fit in 5 moves | Previous plan + `rsvp_move_cap` conflict; family not saved |
| OQ-15 | `weddingId` format | `w_` + 8 lowercase alphanumerics |
| OQ-16 ✅ | Guest object in request bodies | CSV column names, string values |

---

## 9. Your fallbacks

| Problem | Fallback |
|---|---|
| `StartSyncExecution` not working within **about 1 hour** | Point `POST /solve` and `POST /rsvp` at `SolveFunction` (normal `HttpApi` events, `FALLBACK_INLINE=true`). Keep the state machine in the template. Note it in `DECISIONS.md`; the video and write-up must describe what's actually deployed |
| `sam` missing/broken | `aws cloudformation package` + `deploy`; or console-created Lambdas for the demo |
| CORS "blocked" but curl works | Exact Amplify URL (no trailing slash) in `CorsConfiguration` + `Access-Control-Allow-Origin` in proxy responses |
| `Task timed out after 3.00 seconds` | `Timeout: 29`, `MemorySize: 1024` in `Globals` |
| `Runtime.ImportModuleError` | `CodeUri: ../backend/` + `Handler: handlers.<x>.handler`; `solver/` inside `backend/` |
| `KeyError: 'body'` | `parse_event` handles both shapes |
| 503/504 on `/solve` | Set `SOLVER_MAX_STEPS=10000` |
| Float `TypeError` | `planJson` string |
| Amplify build red | Check app root/commands/`dist`; else build locally and drag `dist` into Amplify manual deploy |
| Calls go to `undefined/solve` | Set `VITE_API_URL`, then **redeploy** |
| Bedrock `AccessDenied` | Enable a model in `ap-southeast-2` (no cross-Region calls); else the regex fallback; else cut P2 |
| Backend down while recording | Jenny's `?demo=offline` (needs your A-12 file) |

---

## 10. Tests you own

### Handler tests (pytest, DynamoDB stubbed)
| ID | Check |
|---|---|
| HT-01 | Proxy event and Step Functions event both parse |
| HT-02 | Saving `soft: 142.5` works (`planJson` string) |
| HT-03 | Two saves → versions 1, 2; latest = 2 |
| HT-04 | Conditional-put clash → retry once; a second clash → 409 |
| HT-05 | All errors are `{error, detail?}`; an unexpected exception → generic 500 |
| HT-06 | Every proxy response has `Access-Control-Allow-Origin` |
| HT-07 | Lock to a full table / breaking keep-apart → 409, plan unchanged |
| HT-08 | `{hallId, sample:true}` stores 400 guests |
| HT-09 | `/seat` returns only `name`, `tableId`; `name=a` → 400; ≤ 10 results |

### Step Functions
| ID | Check |
|---|---|
| SF-01 | Valid wedding → `SUCCEEDED`; `output` parses to a full plan |
| SF-02 | Unknown wedding → `FAILED`; cause says "Wedding … not found."; visible in logs |
| SF-03 | 600-guest list: every state payload < 256 KB |

### API smoke script (PowerShell)
```powershell
$api = "https://<api-id>.execute-api.ap-southeast-2.amazonaws.com"
$json = "application/json"
function Get-Plan($r) { if ($r.status) { if ($r.status -ne "SUCCEEDED") { throw $r.cause }; $r.output | ConvertFrom-Json } else { $r } }

$wid = (Invoke-RestMethod -Method Post -Uri "$api/weddings" -ContentType $json -Body '{"hallId":"lawn_tent","sample":true}').weddingId   # API-01
$t = Measure-Command { $plan = Get-Plan (Invoke-RestMethod -Method Post -Uri "$api/solve" -ContentType $json -Body (@{weddingId=$wid} | ConvertTo-Json)) }   # API-03
"{0:N1}s" -f $t.TotalSeconds; $plan.score
Invoke-RestMethod "$api/plan/$wid" | Select-Object version, score                    # API-06
Invoke-RestMethod "$api/explain/$wid/G001"                                           # API-07
Invoke-RestMethod "$api/seat/${wid}?name=sharma"                                     # API-08 (braces: ? is legal in PS variable names)
$family = Get-Content data\late_family_sharma.json -Raw | ConvertFrom-Json          # {"guests":[...]}, no weddingId
$family | Add-Member -NotePropertyName weddingId -NotePropertyValue $wid
$plan2 = Get-Plan (Invoke-RestMethod -Method Post -Uri "$api/rsvp" -ContentType $json -Body ($family | ConvertTo-Json -Depth 5))   # API-04
"moved: $($plan2.moved.Count)"
try { Invoke-RestMethod -Method Post -Uri "$api/weddings" -ContentType $json -Body '{"hallId":"lawn_tent","guests":[{"guest_id":"X1","name":"","side":"B"}]}' }
catch { $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }         # API-02 → 400
curl.exe -i -X OPTIONS "$api/solve" -H "Origin: https://<amplify-url>" -H "Access-Control-Request-Method: POST"   # API-10
```
In Windows PowerShell 5.1, `curl` is an alias for `Invoke-WebRequest`; use `curl.exe`.

| ID | Pass when |
|---|---|
| API-01 | 200, `weddingId` like `w_xxxxxxxx` |
| API-02 | 400 with row numbers in `detail` |
| API-03 | `hardBreaks = 0`, < 12 s warm (must be < 30 s) |
| API-04 | `moved.Count ≤ 5`, `hardBreaks = 0`, version + 1 |
| API-05 | Lock then unlock works |
| API-06 | Latest version; 404 for an unknown id |
| API-07 | Non-empty reasons |
| API-08 | Only `{name, tableId}` |
| API-09 | `{rule}` (P2) |
| API-10 | `access-control-allow-origin` = the Amplify URL; a random origin is refused |
| API-11 | Unknown route/id → JSON 404, never HTML/XML |

---

## 11. Handoffs

| You give | To | When |
|---|---|---|
| Decided open questions + updated `contract.md` | Suhas, Jenny | Thu night |
| Amplify URL | Jenny | Thu |
| `ApiUrl` (mock handlers) | Jenny | Fri AM |
| Real `/solve` | Jenny | Fri 2 PM |
| All routes live + `VITE_API_URL` set | Jenny | Fri 9 PM |
| `offline_plan.json` (offline bundle from a real run) | Jenny | Sat AM |

| You get | From | When |
|---|---|---|
| `data/sample_wedding.csv`, `data/halls/*.json`, `data/late_family_sharma.json` | Suhas | Thu |
| `solver.api` (§5.1) merged | Suhas | **Fri 2 PM** |
| Lock support in `solver.api` | Suhas | Sat AM |
| Frontend PRs to merge | Jenny | each checkpoint |

---

## 12. Integration checkpoints

**Fri 2 PM:** merge `lane-b-solver` → pull → `.\infra\build.ps1; sam deploy` → API-01, API-03 → post `✅ Fri 2 PM` with `ApiUrl` in chat.
**Fri 9 PM:** all routes deployed → API-01…08, API-10 → Amplify env `VITE_API_URL`, `VITE_USE_MOCKS=false` → Redeploy → walk Jenny's flow on the live URL; check the browser console for CORS errors → post `✅ Fri 9 PM` or `❌ + fallback chosen`.
**Sunday before recording:** call sample → solve → explain → seat → RSVP once to warm every Lambda; create a fresh wedding for the take.

---

## 13. Definition of done and PR rules

1. Works end to end for its feature (one feature that works beats five that almost do).
2. Matches the contract exactly.
3. Its tests pass; `black backend/handlers; ruff check backend/handlers; pytest backend/handlers` is clean.
4. Small PR into `main`, no AI co-author lines.
5. You merge everyone's PRs. Shared files (`README.md`, `docs/contract.md`, root config) are only edited by you.

**After judging:** `aws s3 rm s3://<bucket> --recursive`, `sam delete --stack-name shaadi-seating --region ap-southeast-2`, delete the Amplify app and remove the teammates in AWS Settings. Keep the budget alert.

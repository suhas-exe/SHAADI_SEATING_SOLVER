# Risk Register

**Owner:** Prateek (lane A) · **Last updated:** 17 Dec 2026
Every breakage point in section 8 of [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md) is a row here, plus the risks found while writing these documents (section 12). Symptom-first fixes are in [`DEPLOYMENT_RUNBOOK.md` §9](DEPLOYMENT_RUNBOOK.md#9-troubleshooting-abstract-section-8-by-symptom).

**Scale:** Likelihood (L) and Impact (I): H = high, M = medium, L = low. **Lane:** A / B / C / All.
**Rule:** if a risk is triggered and the fix takes more than about 1 hour, switch to the fallback and tell the team.

---

## 1. Top risks to watch

| ID | Risk | L | I | Why it's top |
|---|---|---|---|---|
| R-API-04 | Step Functions sync integration eats the afternoon | H | M | Unfamiliar config; 1-hour time box + direct-Lambda fallback |
| R-API-01 | CORS blocks the browser at Fri 9 PM | H | H | Classic integration-night failure; test API-10 early |
| R-TEAM-07 | Integration only at the end | M | H | Two hard checkpoints (Fri 2 PM, 9 PM) |
| R-SOL-01 | Solver over 8 s / 10 s | M | H | P0 metric; incremental scoring from the start |
| R-NEW-04 | UI can't show guest names after a refresh or sample load | H | H | Gap in the frozen contract; decide OQ-3 on Thursday |
| R-DEMO-01 | Backend down while recording | L | H | `?demo=offline` |

## 2. Local setup on Windows (abstract 8.1)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-ENV-01 | Python version mismatch: "runtime not found" in SAM build | M | M | A | Install Python 3.12; check `py -3.12` | Set the Lambda runtime to the installed version (3.11 is fine) |
| R-ENV-02 | SAM CLI missing or broken: `sam` not recognised | M | H | A | Install the SAM CLI MSI on Thursday; restart the terminal | `aws cloudformation package/deploy`; or Lambdas created by hand in the console for the demo |
| R-ENV-03 | `sam build` wants Docker | L | M | A | Never use `--use-container`; stdlib-only solver | — |
| R-ENV-04 | CRLF line endings: odd script errors | M | L | A | `.gitattributes` with `* text=auto eol=lf` committed first | `git add --renormalize .` |
| R-ENV-05 | Node version: Vite build fails | M | M | C | Node 20 LTS locally and in Amplify | Node 22 on both (see R-NEW-03) |

## 3. AWS account and permissions (8.2)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-AWS-01 | No credentials: `Unable to locate credentials` | M | M | A | `aws login` (no access keys); never commit `~/.aws/` | `aws login` again when the 12 h session expires |
| R-AWS-02 | IAM role missing permissions: `AccessDenied` in logs | H | M | A | SAM policy templates per function ([`ARCHITECTURE.md` §8](ARCHITECTURE.md#8-security-and-iam)); never `*` on everything | Add the missing template and redeploy |
| R-AWS-03 | Wrong region: resources "not found" | M | M | All | `ap-southeast-2` in SAM config, frontend env and console | — |
| R-AWS-04 | Unexpected cost: bill alert | L | M | A | $5 budget alert on day 1; on-demand DynamoDB; throttling | Delete the stack after judging |
| R-AWS-05 | Student verification not done: can't win | M | H | All | Do it on day 1, before any code | — (no fallback) |

## 4. API Gateway, CORS and Step Functions (8.3)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-API-01 | CORS: "blocked by CORS policy" but curl works | H | H | A | `CorsConfiguration`: Amplify URL + `http://localhost:5173`, GET/POST/OPTIONS, `content-type`; proxy responses include `Access-Control-Allow-Origin`; test API-10 | — |
| R-API-02 | HTTP API 30-second limit: 503/504 on `/solve` | L | H | A/B | Solver time-boxed to 8 s; Lambda timeout 29 s | Cut steps to 10,000 |
| R-API-03 | Step Functions sync output is a string: frontend gets `{"output":"{...}"}` | H | L | C | Client unwraps: `JSON.parse(res.output)`, checks `status === "SUCCEEDED"`, else shows `error`/`cause` (FE-16) | — |
| R-API-04 | Step Functions integration hard to configure: `StartSyncExecution` not working within about 1 hour | H | M | A | Template outline ready ([runbook §4.1](DEPLOYMENT_RUNBOOK.md#41-template-outline-infratemplateyaml)) | Point `POST /solve` and `POST /rsvp` at a single `solve` Lambda; keep the state machine in the template; call it from the Lambda if time allows |
| R-API-05 | Express workflow logs missing: can't debug | M | L | A | State machine logging at level ERROR | — |

## 5. Lambda (8.4)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-LAM-01 | `Runtime.ImportModuleError` | M | M | A | `CodeUri: ../backend/` + `Handler: handlers.<x>.handler`; solver package inside `backend/` | — |
| R-LAM-02 | `Task timed out after 3.00 seconds` | H | M | A | `Timeout: 29`, `MemorySize: 1024` in `Globals` | — |
| R-LAM-03 | Cold start during recording | M | L | A | Call every route once before recording | Retake the clip |
| R-LAM-04 | Event shape differs (proxy vs Step Functions): `KeyError: 'body'` | H | M | A | `parse_event` accepts both (HT-01) | — |

## 6. DynamoDB and S3 (8.5)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-DB-01 | Python float rejected: `TypeError: Float types are not supported` | H | M | A | Plan stored as a `planJson` string | `Decimal(str(x))` |
| R-DB-02 | Item over 400 KB | L | M | A | A 400-guest plan is about 30 to 60 KB | Store the JSON in S3 and the key in DynamoDB |
| R-DB-03 | Old plan shown | M | M | A | Query `ScanIndexForward=False, Limit=1` (HT-03) | — |
| R-DB-04 | Concurrent saves overwrite a version | L | M | A | Conditional put `attribute_not_exists(version)`; re-read and retry once (HT-04) | Return 409 |
| R-DB-05 | Browser → S3 upload blocked by CORS | — | — | A/C | **Avoided by design:** rows sent as JSON in `POST /weddings` | — |

## 7. Data import (8.6)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-IMP-01 | Excel CSV with BOM or non-UTF-8 encoding | H | M | B/C | Strip the BOM; `utf-8-sig`, fall back to `cp1252`; PapaParse in the browser (UT-IMP-02/03) | — |
| R-IMP-02 | Missing or extra columns crash the import | M | M | B | Validate the header; list missing columns; ignore unknown ones | — |
| R-IMP-03 | Bad values (`Yes`, `Y`, blank) give wrong rules | H | M | B | Normalise; blank = default; per-row warnings | — |
| R-IMP-04 | `keep_apart_with` points to a missing guest | M | L | B | Ignore that link and warn | — |
| R-IMP-05 | More guests than seats | M | M | B | Validate stops early: "420 guests, 400 seats. Add 2 tables of 10" | — |
| R-IMP-06 | Upload broken right before recording | L | H | C | — | "Load sample wedding" uses the bundled sample on the server |

## 8. Solver (8.7)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-SOL-01 | Too slow (over 8 s) | M | H | B | Incremental scoring; better greedy start | Fewer steps; return the best plan when time is up |
| R-SOL-02 | Stuck with hard breaks | M | H | B | Restart from a new greedy order up to 3 times | Return `conflicts` with a suggested fix (never a silent bad plan) |
| R-SOL-03 | Genuinely infeasible input | L | M | B | Detect upfront: seats < guests, accessible seats < wheelchair users, keep-apart pairs forced together | Explain it with a fix |
| R-SOL-04 | Late RSVP moves too many (`moved > 5`) | M | H | B | Hard cap of 5 | Suggest "Add 1 table" |
| R-SOL-05 | Different result each run: demo not repeatable | M | M | B | `random.Random(42)`; step limit must bind before the time limit (R-NEW-02) | Record from a saved plan |
| R-SOL-06 | Bug in scoring: wrong plans | M | H | B | Unit tests on tiny cases (6 guests, 2 tables) for each rule before scaling up; UT-SCORE-01 | — |

## 9. Frontend and Amplify (8.8)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-FE-01 | API URL missing in the build: calls go to `undefined/solve` | H | H | A/C | Set `VITE_API_URL` in Amplify, then **redeploy** | — |
| R-FE-02 | Deep link 404 (`/seat/w_123`) | H | M | A | Amplify rewrite rule ([runbook §5.4](DEPLOYMENT_RUNBOOK.md#54-spa-rewrite-deep-links-such-as-seatw_123)) | — |
| R-FE-03 | Amplify build fails | M | M | A/C | App root `frontend`, `npm ci && npm run build`, artifacts `dist` | Build locally and drag-and-drop `dist` into an Amplify manual deploy |
| R-FE-04 | SVG slow with 400 guests | M | M | C | Draw tables only; names on hover or in the side panel | — |
| R-FE-05 | Drag and drop fiddly: time sink | H | L | C | Dropdown first | "Move to table" dropdown in the guest panel |
| R-FE-06 | QR code points at localhost | M | M | C | Build the QR URL from `window.location.origin` on the deployed site | — |
| R-FE-07 | Mobile layout broken: bad video shot | M | M | C | Test on a phone Saturday; side panel stacks below 768 px | — |

## 10. Bedrock, P2 only (8.9)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-BR-01 | Model access not enabled or not in the region | H | L | A | Enable a model in `ap-southeast-2` | No cross-Region fallback (ADR-011); use the regex parser for "keep X away from Y" / "keep X with Y" |
| R-BR-02 | Model returns bad JSON | M | L | A | Ask for JSON only; validate against the rule schema; always show the rule for confirmation | Regex parser |

## 11. Demo, submission and team (8.10, 8.11)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-DEMO-01 | Backend down while recording | L | H | C | Pre-warm; stable stack | `?demo=offline` with a precomputed plan bundled in the frontend |
| R-DEMO-02 | Video over 3 minutes | M | M | C | Follow the script; target 2:45 | Cut section 6 (QR) to 10 s |
| R-DEMO-03 | Form issues near midnight | M | H | A | Submit by 6 PM Sunday IST | — |
| R-TEAM-01 | Three different AWS accounts | M | H | A | One account (Prateek's); the others invited as team members | Others work locally against mocks |
| R-TEAM-02 | Frontend blocked waiting for the API | H | M | C | `frontend/src/mocks/*.json` + `VITE_USE_MOCKS=true` | — |
| R-TEAM-03 | Solver blocked waiting for Lambda | M | M | B | Pure Python + CLI + unit tests; never imports boto3 | — |
| R-TEAM-04 | Contract drift (someone renames a field) | M | H | All | Sections 5–6 frozen; change process in [`contract.md` §1](contract.md#1-change-control) | — |
| R-TEAM-05 | Merge conflicts | M | M | All | Each lane owns its folders; shared files edited only by Prateek; small PRs per checkpoint | — |
| R-TEAM-06 | Claude and Gemini write in different styles | H | L | All | Prettier + ESLint, Black + Ruff; configs committed on day 1 | — |
| R-TEAM-07 | Integration only at the end | M | H | All | Checkpoints Fri 2 PM (solver in Lambda) and Fri 9 PM (frontend on the real API) | — |
| R-TEAM-08 | Secrets committed by accident | L | H | All | `.gitignore` covers `.env*`, `samconfig.toml` secrets, `.aws/`; never paste keys into an AI chat | Rotate the key immediately |
| R-TEAM-09 | A teammate drops out | L | H | All | Each lane's P0 is small enough for another person to finish on Saturday morning | Cut P1/P2 first |

## 12. New risks (found while writing these documents)

| ID | Risk / trigger | L | I | Lane | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R-NEW-01 | Step Functions state payload limit (256 KB) exceeded if each state passes full guest lists and plans | L | H | A | States pass ids and the plan only; Lambdas read guests from DynamoDB (SF-03) | Direct-Lambda fallback |
| R-NEW-02 | Seed 42 doesn't give the same plan if the 8 s **time** limit ends annealing (result depends on CPU speed) | M | M | B | Keep 20,000 steps ≤ 4 s on Lambda so the step limit binds (ST-SOLVE-02) | Record the demo from a saved plan |
| R-NEW-03 | Node 20 reached end-of-life in April 2026; newer tools may refuse it | M | L | C | Check on Thursday | Node 22 LTS locally **and** in Amplify |
| R-NEW-04 | The frozen API has no way to fetch guest names or `hallId`, so the planner UI is blank after a refresh or "Load sample wedding" | H | H | A/C | Agree OQ-3 on Thursday: `GET /weddings/{weddingId}` | Return names in mocks and cache the uploaded rows in `localStorage` (doesn't cover the sample) |
| R-NEW-05 | Seat page is public with no auth; scraping guest names | L | M | A | Random 8-char ids; ≥ 2-char queries; ≤ 10 results; names + tables only; API throttling | — |
| R-NEW-06 | CORS needs the Amplify URL before the first SAM deploy | M | M | A | Create the Amplify "hello" app on Thursday, before SAM | Deploy with `localhost` first, then redeploy with the URL |
| R-NEW-07 | Open questions unresolved by Fri morning → lanes build different shapes | M | H | All | Decide OQ-1, 3, 14, 16 (★) on Thursday evening | Proposed defaults in `contract.md` apply automatically |
| R-NEW-08 | The late-RSVP demo shows "0 guests moved": with about 50 spare seats, splitting the family (10 per table) beats moving guests (15 each) | H | M | B | Make `lawn_tent` nearly full (about 410 seats) so the late family's child and wheelchair user force 1–5 moves; ST-RSVP-04 | Show "0 moved, all rules met" honestly and adjust the voice-over |

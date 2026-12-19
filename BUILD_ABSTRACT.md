# Shaadi Seating Solver: build abstract

Pull the repo and point your Claude or Gemini coding session at this file and your lane guide in `docs/` (`LANE_A_BACKEND.md`, `LANE_B_SOLVER.md` or `LANE_C_FRONTEND.md`), then say: **"I am <name>, I own lane <A/B/C>."** It is the full context for building the product. Each person's session builds only its own lane (section 9) and keeps to the shared contracts (sections 5 and 6).

---

## 0. Instructions for the coding session

- You are helping one member of a **team of 3 student developers** build **Shaadi Seating Solver** for the WeMakeDevs AWS Winter hackathon. The team: **Prateek** (uses Claude), **Suhas** (uses Claude), **Jenny** (uses Gemini). Assume Windows unless told otherwise.
- Ask which lane the person owns if they didn't say. Only change files in that lane's folders (section 9). If a change to a shared contract (sections 5 and 6) is needed, stop and tell the person to agree it with the team first.
- Build in the **order in section 9**. Work on a branch named after the lane (`lane-a-backend`, `lane-b-solver`, `lane-c-frontend`), commit at each checkpoint, and open a PR into `main`.
- Make one working feature before starting the next ("one feature that works beats five that almost do" is a judging rule).
- Whenever you hit a failure from **section 8**, use the listed fallback instead of getting stuck.
- **Remove the Claude co-author line:** do not add `Co-Authored-By: Claude` (or any AI co-author or "Generated with" line) to commit messages or PR descriptions.
- Keep it simple: no auth, no extra frameworks, no paid AWS services beyond the free tier.
- Give me Windows-friendly commands (PowerShell), and note when a command differs on Windows.

---

## 1. Context

**Hackathon:** WeMakeDevs AWS Winter (https://www.wemakedevs.org/aws/winter).
**Deadlines (IST):** my own build target is Sat 19 Dec 2026, 12:00 noon. Submissions close Sun 20 Dec 2026 at midnight.
**Submit:** a GitHub repo, a write-up, and a demo video under 3 minutes. There is no live demo. AWS Builder Center student verification is mandatory.
**Judging:** idea and impact, built on AWS (required to win a prize), design and usability, execution (it must actually work), demo video.

**The problem (from the organisers):** Seat 400 guests at a winter wedding. Grandparents should sit away from the draught, wheelchair users need space, and two uncles must be at separate tables. The hard part is finding a workable plan when everyone wants the same warm tables, then adjusting it when a family RSVPs at the last minute. Suggested services: Amplify, Step Functions, Lambda.

**How this solution stands out from generic entries:**
1. **Late RSVP with minimal change.** Adding a late family moves at most 5 existing guests and shows exactly who moved. Generic solutions re-shuffle everyone.
2. **Explain every seat.** Clicking a guest shows why they sit there. If the rules can't all be met, the app names the clashing rules and suggests a fix.
3. **Hall map with warm and cold zones.** Tables are coloured by their distance from heaters and doors, so "away from the draught" is visible.
4. **Lock and drag.** Pin a guest or move them by hand, and the solver respects it.
5. **Find your seat.** Guests scan a QR code, type their name and see their table.

---

## 2. Assumptions (defaults, change if needed)

- Team of 3, about 2.5 days: Prateek (backend and AWS, lead), Suhas (solver), Jenny (frontend). Confirmed by Prateek on 17 Dec.
- Frontend: React + Vite + TypeScript. Backend: Python 3.12 Lambdas.
- All three have AWS set up. **The team deploys to one AWS account only: Prateek's.** Suhas and Jenny are invited as team members in AWS Settings if they need console access. Region **ap-southeast-2 (Sydney)**: the account uses the new AWS experience, which allows one Region only (docs/DECISIONS.md ADR-011). Bedrock is optional (feature 9).
- Hall comes from **3 JSON templates**, not drawn by the user.
- Tables of 8 and 10 seats.
- Test data: a **generated 400-guest sample list** with Indian names.
- A late RSVP may move **at most 5** existing guests.
- No user accounts. A wedding is identified by a random `weddingId` in the URL.

---

## 3. Features and acceptance criteria

P0 = must be in the video. P1 = cut first if late. P2 = only if there is spare time.

| # | Feature | Priority | Done when |
|---|---|---|---|
| 1 | Guest list import | P0 | CSV upload works; "Load sample wedding" loads 400 guests; bad rows give a clear error with the row number |
| 2 | Hall map | P0 | 3 templates; tables placed in SVG; warm-to-cold colour per table; seat counts like 8/10 |
| 3 | Rule engine | P0 | All 7 rules in section 5 are checked; hard rules never broken in a returned plan |
| 4 | Solver | P0 | 400 guests seated in under 10 s, 0 hard breaks on the sample; a score card is shown |
| 5 | Late RSVP, minimal change | P0 | Add a family; at most 5 guests moved; banner "X guests moved, all rules met"; moved guests highlighted |
| 6 | Explain every seat | P0 | Click a guest to see a list of reasons; clashing rules shown in plain words with a suggested fix |
| 7 | Lock and drag | P1 | Pinned guests never move; dragging warns at once if a rule breaks |
| 8 | Find your seat page | P1 | `/seat/:weddingId` with a QR code; name search shows the table and its spot on the map |
| 9 | Rules in plain language | P2 | A sentence becomes a rule via Bedrock, and is shown for confirmation before it's saved |
| 10 | Save and export | P0 save, P1 export | The plan survives a page refresh; download as CSV |

---

## 4. Architecture

```
Browser (React on Amplify Hosting)
   │  HTTPS (VITE_API_URL)
   ▼
API Gateway HTTP API ──► Step Functions Express (sync)
                            Validate ─► Solve ─► CheckRules ─► SavePlan
                              (each step = a Python Lambda)
                                                     │
                                                     ▼
                                              DynamoDB: Weddings, Plans
S3: uploaded CSVs, exports          GET /seat, GET /plan ─► Lambda ─► DynamoDB
```

| Part | Choice |
|---|---|
| Frontend | React + Vite + TypeScript, plain SVG for the hall map, `qrcode` npm package |
| Hosting | AWS Amplify Hosting, connected to the GitHub repo (main branch) |
| API | API Gateway **HTTP API** with CORS enabled |
| Workflow | Step Functions **Express**, started with `StartSyncExecution` |
| Compute | Lambda, Python 3.12, 1024 MB, 29 s timeout, **standard library only** for the solver |
| Storage | DynamoDB on-demand: `Weddings` (PK `weddingId`), `Plans` (PK `weddingId`, SK `version`) |
| Files | S3 bucket for CSV uploads and exports |
| IaC | AWS SAM (`infra/template.yaml`) |
| AI (P2) | Amazon Bedrock (any available text model), via a separate `parseRule` Lambda |

**Repo layout**
```
frontend/        React app
backend/solver/  pure Python solver (no AWS imports) + unit tests
backend/handlers/ Lambda handlers that wrap the solver
infra/template.yaml  SAM template
data/sample_wedding.csv, data/halls/*.json
scripts/generate_sample.py
docs/            architecture image, write-up
```

---

## 5. Data formats

**Guest CSV (UTF-8, header row required)**
```
guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp
G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes
G002,Raju Verma,VERMA_2,groom,adult,no,G117,yes
```
- `side`: bride | groom. `age_group`: child | adult | elderly. `wheelchair`: yes | no.
- `keep_apart_with`: guest_ids separated by `;`. `rsvp`: yes | no | late.

**Hall template JSON**
```json
{
  "id": "lawn_tent",
  "name": "Lawn with tent",
  "width": 1000, "height": 700,
  "features": [
    {"type": "door", "x": 500, "y": 690},
    {"type": "heater", "x": 200, "y": 150},
    {"type": "exit", "x": 980, "y": 350},
    {"type": "stage", "x": 500, "y": 40}
  ],
  "tables": [
    {"id": "T1", "x": 150, "y": 120, "seats": 10, "accessible": false}
  ]
}
```
Warmth per table = closeness to the nearest heater minus closeness to the nearest door, scaled 0 to 1. Compute it once when the hall is loaded.

**Plan JSON (stored and returned)**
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

**Rules**

| Rule | Type | Penalty |
|---|---|---|
| Table capacity | Hard | 1000 per extra guest |
| Keep apart | Hard | 1000 per pair at one table |
| Wheelchair only at accessible tables | Hard | 1000 per guest |
| Child shares a table with an adult of their family | Hard | 1000 per child |
| Keep family together | Soft | 10 per extra table a family is split over |
| Elderly in warm seats | Soft | 20 × (1 − warmth) per elderly guest |
| Bride and groom sides on their own halves | Soft | 2 per guest on the wrong half |
| Late RSVP move cost (only when re-solving) | Soft | 15 per moved existing guest; hard cap 5 moves |

---

## 6. API contract

| Method + path | Body / query | Returns |
|---|---|---|
| `POST /weddings` | `{hallId, guests:[...]}` or `{hallId, sample:true}` | `{weddingId}` |
| `POST /solve` | `{weddingId}` | plan JSON |
| `POST /rsvp` | `{weddingId, guests:[...new family]}` | plan JSON with `moved` filled in |
| `POST /lock` | `{weddingId, guestId, tableId or null}` | plan JSON |
| `GET /plan/{weddingId}` | none | latest plan JSON |
| `GET /explain/{weddingId}/{guestId}` | none | `{guestId, tableId, reasons:[...]}` |
| `GET /seat/{weddingId}?name=` | none | `[{name, tableId}]` (names and tables only) |
| `POST /parse-rule` (P2) | `{weddingId, text}` | `{rule}` for confirmation |

All errors return `{error: "plain message", detail?: ...}` with a 4xx or 5xx status.

---

## 7. Solver design (pure Python, standard library only)

1. **Greedy start:** place guests in this order: wheelchair users (accessible tables only), keep-apart pairs, elderly (warmest tables), then families from largest to smallest (whole family at one table if it fits, otherwise neighbouring tables), then everyone else. Locked guests are placed first and never moved.
2. **Improve:** simulated annealing for at most 20,000 steps or **8 seconds**, whichever comes first. Each step either moves one guest to a table with a free seat or swaps two guests. Keep the change if the score drops, or with probability `exp(-delta / T)` otherwise.
3. **Use a fixed random seed** (`random.Random(42)`) so the same input gives the same plan, which makes demos repeatable.
4. **Score incrementally:** recompute only the 2 tables a step touched, not all 400 guests.
5. **Late RSVP:** start from the saved plan. Put the new family into empty seats first. Only if they don't fit, allow moves, with the move-cost penalty and a hard cap of 5 moved guests. Return `moved`.
6. **Explain:** for a guest, list each rule that is satisfied or broken at their table in plain English, for example "Warm zone (warmth 0.82)", "2 tables from the exit", "Sitting with 5 of 6 Sharma family members".
7. **Infeasible:** if hard breaks are still above 0 at the end, return the best plan **plus** `conflicts` that name the rules and give a suggested fix ("Add 1 table of 10", "Mark T12 as accessible").

The solver module must be importable and runnable locally: `python -m solver data/sample_wedding.csv data/halls/lawn_tent.json`.

---

## 8. Breakage points and fallbacks

Check this list whenever something fails.

### 8.1 Local setup (Windows)
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Python version mismatch | SAM build says runtime not found | Install Python 3.12 and make sure `py -3.12` works; or set the Lambda runtime to the version that's installed (3.11 is fine) |
| SAM CLI missing or broken on Windows | `sam` not recognised | Install the AWS SAM CLI MSI; restart the terminal. Fallback: deploy with `aws cloudformation package/deploy`, or create the Lambdas by hand in the console for the demo |
| `sam build` wants Docker | Error about containers | Don't use `--use-container`. The solver uses the standard library only, so there's nothing to compile |
| CRLF line endings | Odd script errors | Add `.gitattributes` with `* text=auto eol=lf` |
| Node version | Vite build fails | Use Node 20 LTS locally and set Node 20 in the Amplify build settings |

### 8.2 AWS account and permissions
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| No credentials configured | `Unable to locate credentials` | `aws login` (browser sign-in, no access keys; sessions last 12 h, renewable for 90 days) |
| IAM role missing permissions | `AccessDenied` in CloudWatch logs | Use SAM policy templates (`DynamoDBCrudPolicy`, `StepFunctionsExecutionPolicy`, `S3CrudPolicy`); never `*` on everything |
| Wrong region | Resources "not found" | Use `ap-southeast-2` everywhere: SAM config, the frontend env and the console |
| Unexpected cost | Bill alert | Set a $5 budget alert on day 1; on-demand DynamoDB; delete the stack after judging |
| Student verification not done | Can't win | Do it on day 1, before any code |

### 8.3 API Gateway, CORS and Step Functions
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| CORS | Browser says "blocked by CORS policy" but curl works | Set `CorsConfiguration` on the HTTP API (allow origin = Amplify URL and `http://localhost:5173`, methods GET/POST/OPTIONS, header `content-type`). Lambda-proxy responses must also include `Access-Control-Allow-Origin` |
| HTTP API 30-second limit | 503/504 on `/solve` | Solver time-boxed to 8 s; Lambda timeout 29 s. If still slow, cut steps to 10,000 |
| Step Functions sync output is a string | Frontend gets `{"output":"{...}"}` | Parse `JSON.parse(res.output)`; check `status === "SUCCEEDED"`, otherwise show `error`/`cause` |
| Step Functions integration hard to configure | Can't get `StartSyncExecution` working within about 1 hour | **Fallback:** point `POST /solve` and `POST /rsvp` straight at a single `solve` Lambda. Keep the state machine in the template for the architecture story and call it from that Lambda if time allows |
| Express workflow logs missing | Can't debug | Turn on CloudWatch logging for the state machine (level ERROR) |

### 8.4 Lambda
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Import error | `Runtime.ImportModuleError` | Handler path must match `CodeUri` + `Handler` (`handlers.solve.handler`); solver package copied into the build |
| Timeout | `Task timed out after 3.00 seconds` | The default is 3 s, so set `Timeout: 29` and `MemorySize: 1024` in `Globals` |
| Cold start during recording | First call is slow | Call `/solve` once before recording; the video can be retaken |
| Event shape differs (proxy vs Step Functions) | `KeyError: 'body'` | Handlers accept both: if `"body" in event`, `json.loads(event["body"])`, else use `event` directly |

### 8.5 DynamoDB and S3
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Python float rejected | `TypeError: Float types are not supported` | Store the plan as a **JSON string** attribute (`planJson`), not nested numbers; or convert with `Decimal(str(x))` |
| Item over 400 KB | `ValidationException: Item size has exceeded` | A 400-guest plan is about 30 to 60 KB, which fits. If guests or plans grow, store the JSON in S3 and keep the S3 key in DynamoDB |
| Reading the latest version | Old plan shown | Query `Plans` with `ScanIndexForward=False, Limit=1` |
| Concurrent saves | Version overwritten | Conditional put `attribute_not_exists(version)`; on failure, read again and retry once |
| S3 upload from the browser blocked | CORS error on upload | Skip S3 for upload: send the parsed CSV rows as JSON in `POST /weddings` (400 rows is small) |

### 8.6 Data import
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Excel CSV with BOM or a non-UTF-8 encoding | First header is `\ufeffguest_id`, garbled names | Strip the BOM; decode with `utf-8-sig`, fall back to `cp1252`; parse in the browser with PapaParse |
| Missing or extra columns | Crash | Validate the header; list missing columns in the error; ignore unknown columns |
| Bad values (`Yes`, `Y`, blank) | Wrong rules | Normalise case; treat yes/y/true/1 as yes; blank = default; return warnings per row |
| `keep_apart_with` points to a missing guest | KeyError | Ignore that link and add a warning |
| More guests than seats | Solver can't place everyone | Validate step stops early: "420 guests, 400 seats. Add 2 tables of 10" |
| Upload broken right before recording | Nothing to show | **Fallback:** the "Load sample wedding" button uses the bundled sample on the server |

### 8.7 Solver
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Too slow | Over 8 s | Incremental scoring; fewer steps; better greedy start; return the best plan when the time is up |
| Stuck with hard breaks | `hardBreaks > 0` | Restart from a new greedy order up to 3 times; otherwise return `conflicts` with a suggested fix (never a silent bad plan) |
| Genuinely infeasible input | Can't satisfy | Detect it upfront (seats < guests, accessible seats < wheelchair users, keep-apart pairs inside one family that must sit together) and explain it |
| Late RSVP moves too many | `moved > 5` | Hard cap; if it can't fit within 5 moves, suggest "Add 1 table" instead |
| Different result each run | Demo not repeatable | Fixed seed |
| Bug in scoring | Wrong plans | Unit tests on tiny cases (6 guests, 2 tables) for each rule before scaling up |

### 8.8 Frontend and Amplify
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| API URL missing in the build | Calls go to `undefined/solve` | Set `VITE_API_URL` in Amplify environment variables, then **redeploy** (Vite bakes env vars in at build time) |
| Deep link 404 (`/seat/w_123`) | Amplify returns 404 or an XML error | Add an Amplify rewrite rule: source `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>` → `/index.html`, type 200 |
| Amplify build fails | Red build | Check the `amplify.yml` app root is `frontend`, the build command is `npm ci && npm run build`, and the artifacts folder is `dist`. **Fallback:** `npm run build` locally and drag-and-drop the `dist` folder into Amplify manual deploy |
| SVG slow with 400 guests | Laggy map | Draw tables only; show names on hover or in the side panel, not 400 text labels |
| Drag and drop fiddly | Time sink | **Fallback:** a "Move to table" dropdown in the guest panel |
| QR code points at localhost | Phone can't open it | Build the QR URL from `window.location.origin` on the deployed site |
| Mobile layout broken | Bad video shot | Test on a phone on Saturday; side panel stacks under the map below 768 px |

### 8.9 Bedrock (P2 only)
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Model access not enabled or not in the region | `AccessDeniedException` / model not found | Enable a model in `ap-southeast-2` (cross-Region calls are blocked, ADR-011). **Fallback:** a regex parser for "keep X away from Y" and "keep X with Y" |
| Model returns bad JSON | Parse error | Ask for JSON only, validate against the rule schema, and always show the rule for confirmation |

### 8.10 Demo and submission
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Backend down while recording | No demo | Add a `?demo=offline` mode that loads a precomputed plan JSON bundled in the frontend, so the video can still be recorded |
| Video over 3 minutes | Penalty | Follow the script; target 2:45 |
| Form issues near midnight | Missed deadline | Submit by 6 PM Sunday IST |

### 8.11 Team of 3 working in parallel
| What breaks | Symptom | Fallback / fix |
|---|---|---|
| Three different AWS accounts | Frontend points at a backend nobody else can see; double cost | One account (Prateek's) for the deployed stack. Others are invited as team members in AWS Settings, or work locally against mocks |
| Frontend blocked waiting for the API | Jenny idle until Friday night | Jenny builds against `frontend/src/mocks/*.json` (sample plan, explain and seat responses that match section 6) with a `VITE_USE_MOCKS=true` switch |
| Solver blocked waiting for Lambda | Suhas can't test | The solver is pure Python with a CLI and unit tests; it never imports boto3. Prateek's handlers just call `solver.solve(...)` |
| Contract drift (someone renames a field) | Integration breaks Friday night | Sections 5 and 6 are frozen. Any change is agreed in the team chat first, then made in this file and in `docs/contract.md` in the same PR |
| Merge conflicts | Lost work | Each lane owns its folders. Shared files (`README.md`, `docs/contract.md`, root config) are edited only by Prateek. Small PRs, merged at each checkpoint |
| Claude and Gemini write in different styles | Inconsistent code | Prettier + ESLint for the frontend, Black + Ruff for Python, configs committed on day 1 |
| Secrets committed by accident | Leaked AWS keys | `.gitignore` covers `.env*`, `samconfig.toml` secrets, `.aws/`; never paste keys into an AI chat |
| Integration only at the end | Nothing works on Saturday | Integration checkpoints: Fri 2 PM (solver inside Lambda) and Fri 9 PM (frontend on the real API) |
| A teammate drops out | Lane unfinished | Each lane's P0 is small enough for another person to finish on Saturday morning; P1/P2 are cut first |

---

## 9. Build order and checkpoints

### Who owns what

| Lane | Owner | Folders | Owns |
|---|---|---|---|
| A: backend and AWS | Prateek (Claude) | `infra/`, `backend/handlers/`, root config, `docs/contract.md` | SAM template, API Gateway, Step Functions, DynamoDB, S3, Amplify hosting, integration, merging PRs |
| B: solver and data | Suhas (Claude) | `backend/solver/`, `scripts/`, `data/` | Sample data generator, hall templates, scoring, greedy + annealing, explain, late RSVP, conflicts, unit tests |
| C: frontend | Jenny (Gemini) | `frontend/` | Upload and sample screen, hall map, score card, guest panel, late RSVP form, lock/move, find-your-seat page with QR, mocks |

### Timeline (IST)

| When | Lane A (Prateek) | Lane B (Suhas) | Lane C (Jenny) |
|---|---|---|---|
| Thu evening | Repo, `.gitattributes`, lint configs, `docs/contract.md` from sections 5–6; budget alert; Amplify "hello" page live; invite teammates as team members in AWS Settings | `generate_sample.py` → `data/sample_wedding.csv`; 3 hall templates | Vite app; mock JSON files from section 6; static SVG hall map from a template |
| Fri morning | SAM skeleton: HTTP API + CORS, DynamoDB, S3, handlers returning mock data; deployed | Scoring + greedy + annealing + unit tests; CLI under 10 s, 0 hard breaks | Upload/sample screen, warmth colours, score card, guest panel (on mocks) |
| **Fri 2 PM checkpoint** | Suhas's solver wired into the `solve` Lambda; `curl POST /solve` returns a real plan | Merge solver PR | Share the Amplify preview |
| Fri afternoon | Step Functions Express (Validate → Solve → CheckRules → Save); fallback 8.3 if it takes over 1 hour | Explain, late RSVP with max 5 moves, conflicts + suggested fixes | Late RSVP form, moved banner and highlight, conflict messages (on mocks) |
| **Fri 9 PM checkpoint** | Set `VITE_API_URL` in Amplify; all routes live | Fix solver bugs found in integration | Switch off mocks; full flow on the live URL |
| Sat to 12:00 | `/lock`, `/seat`; offline demo plan JSON; Bedrock `/parse-rule` only if all else works | Lock support in the solver; edge-case tests; rule parser regex fallback | Lock/move dropdown or drag, find-your-seat page + QR, mobile layout |
| **Sat 12:00** | **Feature freeze for everyone** | | |
| Sat afternoon | README + architecture image; run the demo flow 3 times | Write-up draft | Polish UI; phone test; screen-record practice runs |
| Sun | Final merge, tag the release, submit by 6 PM | Finalise the write-up | Record and edit the video (under 3 min) |

### Checkpoints in order

The steps below are the same work in a single sequence, for reference:

1. **Setup (Thu evening).** Student verification. Repo, `.gitattributes`, `.gitignore`. AWS CLI configured, budget alert. Vite React app deployed on Amplify. **Checkpoint: live "hello" page.**
2. **Data.** `scripts/generate_sample.py` → `data/sample_wedding.csv` (400 guests, about 60 families, 12 wheelchair users, 6 keep-apart pairs, a mix of sides and ages). 3 hall templates with enough seats (about 450) and accessible tables near the exit. **Checkpoint: files committed.**
3. **Solver locally (Fri morning).** Score, greedy, annealing, explain, late RSVP, and unit tests. **Checkpoint: the CLI prints a valid plan in under 10 s with 0 hard breaks.**
4. **Backend (Fri afternoon).** SAM template: HTTP API + CORS, Lambdas, DynamoDB tables, S3 bucket, Step Functions Express. Deploy with `.\infra\build.ps1` then `sam deploy` (settings in the committed `samconfig.toml`). **Checkpoint: curl `POST /weddings` then `POST /solve` returns a plan.** (Use the 8.3 fallback if Step Functions takes more than 1 hour.)
5. **Frontend core (Fri night).** Upload/sample screen, hall picker, SVG map with warmth colours, score card, guest panel with reasons. **Checkpoint: the full flow works on the Amplify URL.**
6. **Stand-out features (Sat morning, freeze at 12:00).** Late RSVP form + moved banner + highlight, conflict messages, lock/move, find-your-seat page with QR.
7. **Polish (Sat afternoon).** Run the demo flow 3 times from scratch, test on a phone, README with the architecture image, offline demo mode. Bedrock only if everything else works.
8. **Submit (Sun).** Record the video, write-up, submit by 6 PM IST.

---

## 10. Demo video script (about 2:45)

1. 0:00 to 0:20. The problem: 400 guests, a cold night, two uncles who must not meet.
2. 0:20 to 0:45. Load the sample wedding and pick the lawn-with-tent hall. The warm and cold zones show.
3. 0:45 to 1:15. Solve. The tables fill. The score card shows 0 rules broken.
4. 1:15 to 1:40. Click Nani to see her reasons; click an uncle to see he's 4 tables away.
5. 1:40 to 2:10. Add the late Sharma family of 6. "3 guests moved, all rules met." The moved guests flash.
6. 2:10 to 2:30. Scan the QR code on a phone and find a seat.
7. 2:30 to 2:45. Architecture: Amplify, API Gateway, Step Functions, Lambda, DynamoDB, S3.

---

## 11. Out of scope

User accounts and login, drawing custom halls, more than 600 guests, invitations, payments, multiple events (mehndi, sangeet), and anything not in section 3.

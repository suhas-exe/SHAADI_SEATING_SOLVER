# Architecture Decision Records

**Owner:** Prateek (lane A) · **Last updated:** 17 Dec 2026
Short records of the decisions that shape the build. Each has a status, its context, the decision, and the consequences we accept. To revisit one, raise it in the team chat; don't silently diverge.

| ADR | Decision | Status |
|---|---|---|
| [001](#adr-001-step-functions-express-sync-for-the-seating-workflow) | Step Functions Express (sync) for the seating workflow, with a direct-Lambda fallback | Accepted |
| [002](#adr-002-pure-python-standard-library-solver-greedy--simulated-annealing) | Pure-Python stdlib solver: greedy + simulated annealing, fixed seed | Accepted |
| [003](#adr-003-api-gateway-http-api-not-rest-api) | API Gateway HTTP API, not REST API | Accepted |
| [004](#adr-004-store-plans-as-a-json-string-with-a-version-sort-key) | Plans stored as a JSON string with a version sort key | Accepted |
| [005](#adr-005-send-guest-rows-as-json-no-browser-to-s3-upload) | Guest rows sent as JSON, no browser → S3 upload | Accepted |
| [006](#adr-006-halls-from-3-json-templates) | Halls from 3 JSON templates | Accepted |
| [007](#adr-007-no-auth-random-weddingid-limited-seat-lookup) | No auth: random `weddingId`, limited seat lookup | Accepted |
| [008](#adr-008-bedrock-is-optional-with-a-regex-fallback) | Bedrock optional (P2), regex fallback | Accepted |

---

## ADR-001: Step Functions Express (sync) for the seating workflow

**Context.** Judging rewards building on AWS, and the organisers suggest Amplify, Step Functions and Lambda. Solving has natural stages (validate, solve, check rules, save), and the frontend needs the plan back in one request.

**Decision.** `POST /solve` and `POST /rsvp` use an HTTP API native integration (`StepFunctions-StartSyncExecution`) to an **Express** state machine: **Validate → Solve → CheckRules → SavePlan**, each step a Python Lambda. Simple reads and `/lock` go straight to Lambdas.

**Consequences.**
- ✅ A clear architecture story; each step is independently logged; CheckRules enforces "never a silent bad plan".
- ✅ Express sync fits a request/response UI and is cheap.
- ⚠️ The sync response is an envelope (`{status, output: "<string>"}`), so the client must unwrap it.
- ⚠️ The state payload limit is 256 KB: pass ids and the plan, not full guest lists.
- ⚠️ Integration setup is unfamiliar. **Time box of 1 hour**; then point both routes at a single `solve` Lambda that runs the 4 steps inline, and keep the state machine in the template. The client handles both shapes, so the switch is invisible to lane C.

## ADR-002: Pure-Python standard-library solver (greedy + simulated annealing)

**Context.** 400 guests and 7 rules (4 hard, 3 soft) plus a move cost, a hard deadline of 8 s per solve, a 2.5-day build, and Lambda packaging pain on Windows (no Docker builds).

**Decision.** A Python package using only the standard library: a rule-ordered greedy start (locked → wheelchair → keep-apart → elderly → families by size → others), then simulated annealing for at most 20,000 steps or 8 s, with move and swap steps, incremental scoring of the 2 touched tables, and `random.Random(42)`.

**Alternatives rejected.** OR-Tools CP-SAT or MILP: an exact solver would be ideal, but its native wheels complicate SAM builds on Windows, and the time to model it would compete with the P0 features. Pure greedy: fast but leaves soft-score quality and hard-break recovery on the table.

**Consequences.**
- ✅ Nothing to compile; the solver runs identically on laptops and Lambda; unit-testable without AWS.
- ✅ Repeatable demos thanks to the fixed seed, as long as the step limit (not the time limit) ends the run.
- ⚠️ No optimality guarantee. Mitigated by restarts (up to 3) and explicit `conflicts` with suggested fixes.

## ADR-003: API Gateway HTTP API, not REST API

**Context.** A single front door is needed for ~9 routes, with CORS and a Step Functions integration.

**Decision.** HTTP API with `CorsConfiguration`, Lambda proxy integrations, and the native Step Functions integration.

**Consequences.**
- ✅ Cheaper and simpler than REST API; built-in CORS; native `StartSyncExecution` integration.
- ⚠️ A 30-second integration timeout (solver budget 8 s, Lambda 29 s). No request validation or usage plans (not needed). Stage-level throttling is used for cost safety.

## ADR-004: Store plans as a JSON string with a version sort key

**Context.** DynamoDB rejects Python floats (`soft: 142.5`) and limits items to 400 KB. Plans change with every solve, RSVP and lock, and the UI always wants the latest.

**Decision.** Table `Plans` with PK `weddingId` and SK `version` (number). The whole plan is stored as a `planJson` **string** attribute. Writes are conditional on `attribute_not_exists(version)`; reads query `ScanIndexForward=False, Limit=1`. Guests are stored in `Weddings` the same way (`guestsJson`).

**Consequences.**
- ✅ No `Decimal` conversion bugs; full history of versions for free; latest read is one query.
- ✅ A 400-guest plan is about 30 to 60 KB, well under 400 KB.
- ⚠️ Can't query inside a plan (not needed). Above about 400 KB, move the JSON to S3 and store the key.

## ADR-005: Send guest rows as JSON; no browser-to-S3 upload

**Context.** Browser uploads to S3 need presigned URLs and bucket CORS, a known time sink. 400 rows are small (about 60 KB).

**Decision.** The browser parses the CSV with PapaParse and sends rows as JSON in `POST /weddings`. The Lambda archives the upload to S3 (`uploads/{weddingId}.json`), and SavePlan archives export CSVs (`exports/{weddingId}/v{n}.csv`). The user's CSV download is built in the browser.

**Consequences.**
- ✅ One less CORS surface; validation errors come back with row numbers in one response.
- ✅ S3 is still used for uploads and exports, server-side.
- ⚠️ Very large lists would hit request size limits; out of scope (> 600 guests).

## ADR-006: Halls from 3 JSON templates

**Context.** Drawing custom halls is out of scope; the problem is about warm and cold zones, doors, heaters and accessibility.

**Decision.** 3 hall templates in `data/halls/*.json` (tables of 8 and 10, about 450 seats, accessible tables near the exit). Warmth is computed once per hall load from heater and door positions. The same files are copied into the Lambda package and the frontend at build time.

**Consequences.**
- ✅ Visual warm/cold map with no editor; one source of truth for hall geometry.
- ⚠️ Users can't change tables. A conflict fix like "Add 1 table of 10" is advice, not an in-app action.
- ⚠️ Warmth is computed in Python and TypeScript: parity test FE-04.

## ADR-007: No auth: random `weddingId`, limited seat lookup

**Context.** Accounts are out of scope, but guest names shouldn't be trivially scraped.

**Decision.** A wedding is identified by a random `weddingId` (`w_` + 8 characters from a cryptographic RNG) in the URL. Anyone with the planner link can edit. The public seat endpoint returns only `{name, tableId}`, needs at least 2 characters, returns at most 10 results, and API throttling is on.

**Consequences.**
- ✅ Zero login friction for the demo and for guests.
- ⚠️ The planner link is a bearer secret: share it only with organisers. Acceptable for a hackathon; a real product would add auth (Cognito).

## ADR-008: Bedrock is optional, with a regex fallback

**Context.** "Rules in plain language" is a nice touch (P2), but model access and regional availability are uncertain.

**Decision.** A separate `parseRule` Lambda calls any available Bedrock text model, asks for JSON only, validates it, and always shows the rule for confirmation. If no model is enabled in the project Region (`ap-southeast-2`; cross-Region calls are blocked, ADR-011), a regex parser handles "keep X away from Y" and "keep X with Y". Built only if everything else works.

**Consequences.**
- ✅ No P0 work depends on Bedrock.
- ⚠️ If cut, the write-up mentions it as future work.

**Status (Sat 19 Dec).** Built (A-13) with the regex parser only: `handlers/parse_rule.py` calls `solver.api.parse_rule_text`, so the route is free, instant and needs no model access. A Bedrock call can be added behind the same route later without changing the contract.

## ADR-009: Handlers reach the solver through one adapter (placeholder retired)

**Context.** Lane A must deploy handlers on Friday morning (A-05), before lane B's `solver.api` merges at 2 PM (B-06). Mock JSON alone would prove the deploy but not the storage, versioning and Step Functions flow.

**Decision.** Every handler imports the solver from `backend/handlers/engine.py`. It uses `solver.api` when that package exists; until then it uses `handlers/placeholder_solver.py`, which has the same signatures and returns contract-shaped results from a simple capacity fill (capacity, wheelchair and keep-apart checked; no annealing, warmth or minimal-change RSVP). Once `backend/solver/` merges, the adapter switches over with no handler change; the placeholder is deleted at A-07.

**Status (Fri 18 Dec).** Done. `solver.api` merged (#8), every handler runs on it, and `placeholder_solver.py` is deleted. `engine.py` now imports `solver.api` directly, with no fallback.

**Consequences.**
- ✅ The whole API (create → solve → RSVP → lock → explain → seat) works end to end on day 1, so Jenny can test against the live API early.
- ⚠️ While it lived, placeholder plans were valid but not good, and explain reasons said "Placeholder seating" so nobody mistook them for the real solver.

## ADR-010: Node 22 in Amplify

**Context.** The abstract fixes Node 20, which reached end-of-life in April 2026; the frontend uses Vite 8.

**Decision.** `amplify.yml` uses Node 22 LTS, as allowed by the runbook's Node note. Local machines should use Node 22 or later.

**Consequences.**
- ✅ Supported runtime for Vite 8 and Amplify.

## ADR-011: Region ap-southeast-2 (Sydney), not ap-south-1

**Context.** The abstract fixed `ap-south-1` (Mumbai). Prateek's AWS account was created with the new AWS experience on the Free plan. A project there has exactly one Region, set from the contact address (here `ap-southeast-2`), and Lambda, API Gateway and other Regional resources can't be created anywhere else. Cross-Region calls are blocked too.

**Decision.** Deploy everything to `ap-southeast-2`: the SAM stack (`samconfig.toml`), the Amplify app, and Bedrock if feature 9 is reached. Teammates get console access as team members invited from AWS Settings, not as IAM users. The CLI signs in with `aws login`; no access keys.

**Consequences.**
- ✅ Deploys work. All services the stack uses (Lambda, API Gateway, Step Functions, DynamoDB, S3, CloudFormation, CloudWatch Logs, Amplify) are on the Free plan's list.
- ⚠️ Slightly higher latency from India than Mumbai would give (about 100–150 ms more per request). Solve time is dominated by the solver, so the demo is unaffected.
- ⚠️ Bedrock (P2) must use a model enabled in Sydney; there is no `us-east-1` fallback.

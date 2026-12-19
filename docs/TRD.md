# Technical Requirements Document (TRD)

**Product:** Shaadi Seating Solver · **Last updated:** 17 Dec 2026
**Audience:** lanes A, B and C, and their AI coding sessions
**Reads with:** [`SRS.md`](SRS.md) (what), [`ARCHITECTURE.md`](ARCHITECTURE.md) (shape), [`contract.md`](contract.md) (frozen formats)

This document says **how** each lane builds its part. Anything marked **PROPOSED** is a default chosen to fill a gap in the abstract. Use it unless the team agrees otherwise; the matching open question is in [`contract.md` §9](contract.md#9-open-questions).

---

## 1. Technology stack

| Layer | Choice | Version | Notes |
|---|---|---|---|
| Frontend | React + Vite + TypeScript | Node **20 LTS**, React 18, Vite 5, TS 5 | Plain SVG for the map |
| Frontend libs | `papaparse`, `qrcode` | latest | No router library: a 3-route path switch (§4.2) |
| Frontend dev | ESLint, Prettier, Vitest | latest | Configs committed day 1 |
| Backend runtime | AWS Lambda, **Python 3.12** | 3.11 acceptable (8.1) | 1024 MB, 29 s timeout |
| Solver | Pure Python, **standard library only** | — | No numpy/boto3 in `backend/solver/` |
| Python dev | Black, Ruff, pytest | latest | `pytest` is dev-only, never deployed |
| API | API Gateway **HTTP API** | — | `CorsConfiguration` set |
| Workflow | Step Functions **Express**, `StartSyncExecution` | — | Logging level ERROR |
| Storage | DynamoDB on-demand; S3 | — | `Weddings`, `Plans`; one bucket |
| IaC | AWS SAM | latest CLI | `infra/template.yaml`, no `--use-container` |
| Hosting | AWS Amplify Hosting | — | Connected to GitHub `main` |
| AI (P2) | Amazon Bedrock | any available text model | Separate `parseRule` Lambda |
| Region | **ap-southeast-2** | — | Everywhere: SAM, frontend env, console |

---

## 2. Repository layout and ownership

```
.gitattributes            * text=auto eol=lf                          (A)
.gitignore                .env*, .aws/, samconfig.toml secrets,       (A)
                          node_modules/, dist/, .aws-sam/, __pycache__/,
                          backend/handlers/_data/
pyproject.toml            Black + Ruff + pytest config                 (A)
README.md                                                              (A)
docs/                     these documents; contract.md                 (A)
infra/template.yaml       SAM template                                 (A)
infra/statemachine.asl.json  Step Functions definition                 (A)
infra/build.ps1           copies data/ into backend/handlers/_data, runs sam build (A)
backend/handlers/         one module per route/state + common.py       (A)
backend/solver/           pure Python solver + tests                   (B)
backend/solver/tests/                                                  (B)
scripts/generate_sample.py                                             (B)
data/sample_wedding.csv                                                (B)
data/halls/*.json         3 hall templates                             (B)
frontend/                 React app, mocks                             (C)
amplify.yml               Amplify build spec, appRoot: frontend        (A)
```

Shared files (`README.md`, `docs/contract.md`, root config) are edited only by Prateek.

---

## 3. Lane B: solver (`backend/solver/`)

### 3.1 Modules

| Module | Responsibility | Key functions |
|---|---|---|
| `model.py` | Dataclasses and parsing | `Guest`, `Table`, `Hall`, `Plan`; CSV/rows parsing and normalisation (exposed through `api.py`) |
| `hall.py` | Geometry and warmth | `compute_warmth(hall) -> dict[table_id, float]`; `tables_away(hall, t1, t2) -> int`; `nearest_exit_tables_away(hall, t) -> int` |
| `score.py` | Full and incremental scoring | `full_score(state) -> Score`; `State` class holding per-table aggregates; `delta_move(state, g, to_t)`; `delta_swap(state, g1, g2)`; `apply_move`, `apply_swap` |
| `greedy.py` | Initial placement | `greedy(guests, hall, locked, order_seed=0) -> assignments` |
| `anneal.py` | Simulated annealing | `anneal(state, rng, max_steps=20000, time_limit=8.0, movable=None, move_cap=None) -> State` |
| `feasibility.py` | Upfront checks | `precheck(guests, hall) -> list[Conflict]` |
| `conflicts.py` | Conflicts and fixes | `conflicts_for(state) -> list[Conflict]` |
| `rsvp.py` | Late RSVP | `add_family(prev_plan, guests, new_guests, hall) -> Plan` |
| `explain.py` | Reasons | `explain(plan, guests, hall, guest_id) -> {guestId, tableId, reasons}` |
| `api.py` | Public entry points used by handlers | `load_hall`, `parse_guests`, `load_guests_csv`, `guests_to_rows`, `precheck`, `solve`, `rsvp`, `score_plan`, `check_move`, `explain`, `parse_rule_text`. **Exact signatures: [`LANE_B_SOLVER.md` §4](LANE_B_SOLVER.md#4-package-layout-and-the-api-prateek-calls)** |
| `__main__.py` | CLI | `python -m solver data/sample_wedding.csv data/halls/lawn_tent.json` prints the score, time taken and hard breaks; `--json` prints the plan |

Handlers import **only** `solver.api`. Nothing in `backend/solver/` imports `boto3` or reads environment variables.

> CLI note: `python -m solver` must run with `backend/` on the path: `cd backend; python -m solver ..\data\sample_wedding.csv ..\data\halls\lawn_tent.json` (PowerShell), or set `$env:PYTHONPATH = "backend"` and run from the repo root with the abstract's exact command.

### 3.2 Normalisation (import)

| Field | Rule | Default if blank | Error if |
|---|---|---|---|
| `guest_id` | trimmed, case kept, unique | — | blank or duplicate |
| `name` | trimmed | — | blank |
| `family_group` | trimmed, upper-cased | `SOLO_<guest_id>` | — |
| `side` | lower-cased | — | not `bride`/`groom` |
| `age_group` | lower-cased | `adult` (warning) | not `child`/`adult`/`elderly` |
| `wheelchair` | yes/y/true/1 → yes; no/n/false/0 → no | `no` | anything else |
| `keep_apart_with` | split on `;`, trimmed, blanks dropped | empty | link to unknown id → **warning**, link ignored |
| `rsvp` | lower-cased | `yes` | not `yes`/`no`/`late` |

- **Row numbers** count the header as row 1, so the first guest is row 2 (matches Excel). **PROPOSED.**
- Errors are collected for all rows, not just the first: `{row, field, message}`.
- `keep_apart_with` is symmetric: A→B implies B→A. Pairs are de-duplicated.
- **Seating set (built, OQ-10):** guests with `rsvp` = `yes` or `late` are seated; `no` is kept but not seated.

### 3.3 Warmth (computed once per hall load, OQ-4)

For each table *t* at (x, y), with hall diagonal `D = sqrt(width² + height²)`:

```
d_heater(t) = distance to the nearest feature of type "heater"
d_door(t)   = distance to the nearest feature of type "door"
c_heater    = 1 - d_heater / D        (0 if the hall has no heater)
c_door      = 1 - d_door / D          (0 if the hall has no door)
raw(t)      = c_heater - c_door
warmth(t)   = (raw(t) - min_raw) / (max_raw - min_raw)   over all tables
              (0.5 for every table if max_raw == min_raw)
```

Rounded to 2 decimals for display only; full precision inside the solver. Exits (`type: "exit"`) are **not** draughts; they are used for accessibility and "tables from the exit" reasons.

**Tables away (PROPOSED):** `tables_away(a, b) = round(dist(a, b) / s)`, where `s` is the median nearest-neighbour distance between tables in the hall. Used in reasons such as "4 tables away from Mohan Verma" and "2 tables from the exit".

**Halves (OQ-5):** bride side = left half (`x < width / 2`), groom side = right half.

### 3.4 Scoring

`total = 1000 × hardBreaks + soft`. Lower is better.

| Rule | Computation | Weight |
|---|---|---|
| Capacity (H) | Σ over tables of `max(0, seated − seats)` | 1000 each |
| Keep apart (H) | number of keep-apart pairs at the same table | 1000 each |
| Wheelchair (H) | wheelchair guests at tables with `accessible: false` | 1000 each |
| Child with family adult (H) | children at a table with no `adult` **or `elderly`** guest of the same `family_group` (built, OQ-13) | 1000 each |
| Family together (S) | Σ over families of `(distinct tables used − 1)` | 10 each |
| Elderly warm (S) | Σ over elderly guests of `1 − warmth(table)` | × 20 |
| Sides (S) | guests whose table is on the other side's half | 2 each |
| Move cost (S, re-solve only) | existing guests whose table differs from the previous plan | 15 each; **hard cap 5** |

Score object: `{hardBreaks, soft, familiesTogether}`, where `familiesTogether` = families of 2 or more guests seated entirely at one table. `soft` is rounded to 1 decimal in the output.

**Incremental scoring.** `State` keeps, per table: seated count, a `family_group → count` map, a `family_group → (adults, children)` map, and wheelchair and elderly lists. Per family, it keeps the number of tables used. A move of guest *g* from table *a* to *b* changes only:
- capacity, keep-apart, wheelchair and child terms at *a* and *b*;
- *g*'s elderly and side terms;
- *g*'s family tables-used count (−1 if its count at *a* drops to 0, +1 if its count at *b* was 0);
- the move-cost term for *g*, in re-solve mode.

A swap is two moves evaluated together. **Required test:** after 1,000 random steps, the incremental total equals `full_score` (UT-SCORE-01).

### 3.5 Greedy start (FR-SOLVE-1)

1. Place **locked** guests at their tables; they are never moved again.
2. **Wheelchair users** → accessible tables, nearest the exit first, together with their family if the family fits.
3. **Keep-apart pairs** → put the two members at tables at least 2 tables apart (prefer each one's family table).
4. **Elderly** → warmest tables with free seats, keeping families together where possible.
5. **Families**, largest first → one table that fits the whole family (prefer the correct side's half); else split across the nearest neighbouring tables, never leaving a child without a family adult.
6. **Everyone else** → the free seat that adds the least penalty.

A restart (FR-SOLVE-6) uses `order_seed` to shuffle ties within each step, with `random.Random(42 + attempt)`.

### 3.6 Simulated annealing (FR-SOLVE-2…5)

- `rng = random.Random(42)`; `max_steps = 20000`; `time_limit = 8.0` s (`time.perf_counter`). If the API returns 503/504, lower it to 10,000 steps.
- Each step: with probability 0.5, **move** a random non-locked guest to a random table with a free seat; otherwise, **swap** two random non-locked guests at different tables.
- Accept if `delta < 0`, else with probability `exp(-delta / T)`.
- **Temperature (PROPOSED):** `T = T0 × (T_end / T0) ^ p`, with `T0 = 50`, `T_end = 0.5` and `p = max(step / max_steps, elapsed / time_limit)`. At these temperatures a hard break (+1000) is effectively never accepted.
- Track the best state seen; return the best, not the last.
- **Determinism caveat:** a fixed seed gives the same plan only if the run ends on the **step limit**. If the 8 s time limit cuts it short, the result depends on machine speed. Keep 20,000 steps well inside the budget (target ≤ 4 s on Lambda at 1024 MB); the time limit is only a safety net (ST-SOLVE-02).
- **Restarts:** if the best state has `hardBreaks > 0`, re-run greedy + anneal with a new order, up to 3 attempts in total, within the overall 8 s budget. Then attach conflicts (§3.9).

### 3.7 Late RSVP (FR-RSVP-1…6)

Input: the previous plan, the existing guests, the new family, the hall. `movable` = existing non-locked guests + the new guests.

1. **Empty seats first.** Try to seat the whole family at one table with enough free seats (respecting wheelchair, child and keep-apart rules; prefer the warmest table if the family has elderly members, and the correct half). If that fails, try splitting across neighbouring tables with free seats, keeping every child with a family adult. If 0 hard breaks result, return with `moved = []`.
2. **Minimal moves.** For each candidate table *t* (sorted by fewest seats short), `needed = family size − free(t)`. If `needed ≤ 5`, choose `needed` non-locked guests at *t* whose relocation costs least (prefer singletons and guests not elderly or wheelchair users), and move each to the cheapest free seat elsewhere that keeps 0 hard breaks. Score each candidate with the move cost (15 per moved guest); keep the best.
3. Optionally run a short anneal (`max_steps = 2000`) over the **new guests and already-moved guests only**, with `move_cap = 5`: any step that would make more than 5 existing guests differ from the previous plan is rejected.
4. `moved` = existing guest ids whose table differs from the previous plan (always ≤ 5).
5. If no candidate gives 0 hard breaks within 5 moves, return the previous plan with the family **unseated** and a conflict: rule `rsvp_move_cap`, fix "Add 1 table of 10". **Agreed (OQ-14):** in that case the response sets `moved = []` and the family is not saved, so the UI can offer the fix.

### 3.8 Explain (FR-EXPL-1…2)

For guest *g* at table *t*, emit one plain-English reason per relevant rule, in this order:

| Condition | Example text |
|---|---|
| Always | "Table T4 (10 seats, 9 taken)" |
| Elderly guest, or any guest at a warm/cold table | "Warm zone (warmth 0.82)" / "Cold zone near the door (warmth 0.18)" |
| Family size > 1 | "Sitting with 5 of 6 Sharma family members" |
| Wheelchair user | "Accessible table, 2 tables from the exit" |
| Has keep-apart links | "4 tables away from Mohan Verma (keep apart)" |
| Child | "Sitting with an adult from the Sharma family" |
| Side | "On the bride's side of the hall" / "On the groom's side (bride's guest: table was the best free fit)" |
| Locked | "Pinned here by the planner" |
| Moved by late RSVP | "Moved from T7 to make room for the Kapoor family" |
| A rule is broken | "Breaks: keep apart with Mohan Verma (both at T9)" |

Reasons are returned as strings by default; **OQ-2** proposes `{rule, met, text}` objects.

### 3.9 Feasibility and conflicts (FR-SOLVE-7, 8)

Upfront checks (`precheck`) run before greedy; any hit is returned as a conflict without solving:

| Check | Conflict message | Suggested fix |
|---|---|---|
| seated guests > total seats | "420 guests, 400 seats." | "Add 2 tables of 10" (`ceil(over / 10)`) |
| wheelchair users > accessible seats | "12 wheelchair users, 10 accessible seats." | "Mark T12 as accessible" (non-accessible table nearest an exit) |
| keep-apart pair that a hard rule forces together (e.g. a child and the only adult of their family) | "Child Aarav Verma must sit with an adult of the Verma family, but must be kept apart from Raju Verma, the only adult." | "Remove the keep-apart between Aarav and Raju, or add another Verma adult" |
| child whose family has no adult or elderly guest | "Child G123 has no adult from the KAPOOR_3 family." | "Add an adult from KAPOOR_3 or change the age group" |

Post-solve conflicts (`hardBreaks > 0` after restarts): one conflict per broken hard rule instance, with the guests and table named and a fix such as "Move Raju Verma to T11 (free seat, no clash)" or "Add 1 table of 10".

Conflict shape (agreed, OQ-1): `{rule, guestIds, tableId, message, suggestedFix}`.

### 3.10 Sample data and halls (`scripts/`, `data/`)

- `scripts/generate_sample.py --seed 42 --out data/sample_wedding.csv`: **400 guests**, about **60 families**, **12 wheelchair users**, **6 keep-apart pairs** (at least one pair of "uncles" for the demo, e.g. Raju Verma and Mohan Verma), a mix of sides and ages, Indian names, and an elderly "Nani" for the demo. Deterministic for a given seed.
- **3 hall templates** in `data/halls/`, each with about **450 seats** in tables of 8 and 10, at least 2 heaters, at least 1 door, at least 1 exit, a stage, and accessible tables near the exit (enough accessible seats for 12 wheelchair users plus families). Ids (built, OQ-11): `lawn_tent`, `banquet_hall`, `rooftop_terrace`.
- A demo family for the late RSVP (the Sharma family of 6) in `data/late_family_sharma.json`: the `POST /rsvp` body **without** `weddingId` (`{"guests": [...]}`); scripts add the id at run time.
- **Demo tuning (recommended):** under the frozen penalties, a family that fits in empty seats moves nobody (a split costs 10 per table, a move costs 15). To show real minimal moves, make `lawn_tent` nearly full (about 410 seats) so the late family's child and wheelchair user force 1–5 moves. Checked by ST-RSVP-04. Details in [`LANE_B_SOLVER.md` §3.2](LANE_B_SOLVER.md#32-hall-templates-frozen-format).

---

## 4. Lane C: frontend (`frontend/`)

### 4.1 Structure

```
frontend/
  package.json            scripts: dev, build, lint, format, test, predev/prebuild (copy halls)
  copy-halls.mjs          copies ../data/halls/*.json → src/halls/ (gitignored)
  vite.config.ts
  src/
    main.tsx, App.tsx     path switch (§4.2)
    api/types.ts          TypeScript types mirroring contract.md
    api/client.ts         fetch wrapper (§4.3)
    mocks/                wedding.json, wedding_full.json, plan.json, plan_rsvp.json,
                          plan_conflicts.json, explain.json, seat.json,
                          offline_plan.json (for ?demo=offline); see contract.md §7
    lib/warmth.ts         TS port of §3.3; must match the solver to 2 decimals
    lib/rules.ts          client-side hard-rule check for instant drag warnings
    lib/csv.ts            PapaParse wrapper + header check + export CSV builder
    pages/Home.tsx        upload / sample + hall picker
    pages/Planner.tsx     /w/:weddingId
    pages/Seat.tsx        /seat/:weddingId
    components/           HallMap, TableShape, Legend, ScoreCard, GuestPanel, GuestSearch,
                          RsvpForm, MovedBanner, ConflictList, MoveToTable, QrCard
```

### 4.2 Routes (no router dependency)

| Path | Page | Notes |
|---|---|---|
| `/` | Guests & hall | Upload CSV or "Load sample wedding", pick a hall → `POST /weddings` → the Rules tab |
| `/w/:weddingId/:tab` | Planner tabs | Built in #18: `guests`, `rules`, `solve`, `map`, `rsvp`, `seat`; `/w/:weddingId` opens `map` or `solve`; `/w/:weddingId/qr` is the print card. Loads the wedding and `GET /plan`, so it survives a refresh. Details: [`LANE_C_FRONTEND.md` §7](LANE_C_FRONTEND.md) |
| `/seat/:weddingId?hall=<hallId>` | Seat | `hall` in the query string lets the page draw the map without a guest-data endpoint (agreed, OQ-3) |

Amplify needs the SPA rewrite rule for these deep links ([`DEPLOYMENT_RUNBOOK.md` §5](DEPLOYMENT_RUNBOOK.md#5-amplify-hosting)).

### 4.3 API client

- Base URL `import.meta.env.VITE_API_URL`; if `VITE_USE_MOCKS === "true"`, return the files in `src/mocks/` after a 300 ms delay.
- `?demo=offline` in the page URL forces mocks, using `offline_plan.json`, a bundle of `{wedding, plan, rsvpPlan, explain}` from a real run (FR-SAVE-4; see [`LANE_C_FRONTEND.md` §10](LANE_C_FRONTEND.md#10-offline-demo-mode-demooffline)).
- **Step Functions unwrap:** if a response has `status` and `executionArn` keys, then: if `status === "SUCCEEDED"`, return `JSON.parse(res.output)`; else throw `ApiError` with the message from `res.cause` (parse JSON `errorMessage` if possible) or `res.error`. Otherwise return the body as is. This makes the direct-Lambda fallback (8.3) transparent.
- Non-2xx → throw `ApiError(body.error, body.detail)`. Network failure → "Can't reach the server. Try again, or open ?demo=offline."

### 4.4 Hall map

- SVG `viewBox="0 0 {width} {height}"`, scales to the container.
- Tables: circles sized by seats (8 vs 10), fill from a warm-to-cold scale (warm amber → cold blue) by warmth, label `T4` and `9/10`, a wheelchair icon if accessible, a pin badge if it holds a locked guest.
- Features: door, heater, exit and stage icons.
- Draw **tables only**, no 400 name labels; names appear in a hover tooltip (table) and in the side panel.
- Highlight states: selected table, the table of a searched guest, moved guests' tables (pulse for 3 s plus a persistent outline).
- Legend: colour scale with "warm" and "cold" ends and numeric warmth on hover (NFR-USE-2).

### 4.5 Interactions

| Feature | Behaviour |
|---|---|
| Upload | Parse with PapaParse (`header: true`, `skipEmptyLines: true`), strip the BOM from the first header, check required columns, send rows to `POST /weddings`; show `detail[]` row errors in a table |
| Score card | Hard breaks (green if 0, red otherwise), soft score, families together, guests seated / total |
| Guest panel | Search by name → select guest → `GET /explain` → list reasons; "Pin here" and "Move to table" controls |
| Late RSVP | Form with rows of name / age group / side / wheelchair (family group auto-generated) → `POST /rsvp` → banner "X guests moved, all rules met" (or the conflict) → highlight `moved` |
| Lock / move | Drag a guest chip onto a table **or** use the "Move to table" dropdown (fallback). `lib/rules.ts` checks hard rules immediately and shows a warning before calling `POST /lock` |
| Conflicts | List each conflict's `message` and `suggestedFix` in plain words |
| Seat page | Name input (at least 2 characters) → `GET /seat` → list of `{name, tableId}` → tap one to highlight the table on the map |
| QR | `qrcode` renders `${window.location.origin}/seat/${weddingId}?hall=${hallId}` |
| Export | Build a CSV client-side (`guest_id,name,family_group,table_id,locked`) and download it |
| Layout | Below 768 px, the side panel stacks under the map |

### 4.6 Build and hosting config

- `amplify.yml` at the repo root with `appRoot: frontend`, `npm ci && npm run build`, artifacts `dist` (see the runbook). Lane A owns the Amplify app; lane C owns `frontend/`.
- Env vars at build time: `VITE_API_URL`, `VITE_USE_MOCKS`. Changing them needs a **redeploy** (Vite bakes env vars in).

---

## 5. Lane A: backend handlers (`backend/handlers/`)

### 5.1 Modules

| Module | Trigger | Does |
|---|---|---|
| `common.py` | — | `parse_event(event)` (if `"body" in event`: `json.loads(event["body"])`, else `event`), `ok(body, status=200)`, `err(status, message, detail=None)` with CORS headers, DynamoDB/S3 helpers, `new_wedding_id()` using `secrets` |
| `create_wedding.py` | `POST /weddings` | Validate rows with `solver.api.parse_guests` (or load the bundled sample with `solver.api.load_guests_csv` if `sample: true`); reject on errors (400 + `detail`); write the `Weddings` item; archive `uploads/{weddingId}.json` to S3; return `{weddingId}` |
| `validate.py` | SF state 1 | Load the wedding (404 if missing) and latest plan; mode = `rsvp` if `guests` is in the input, else `solve`; validate new guests; run `precheck` |
| `solve.py` | SF state 2 (also the 8.3 fallback target for `/solve` and `/rsvp`) | Call `solver.api.solve` or `solver.api.rsvp`; in fallback mode, also run check and save inline |
| `check_rules.py` | SF state 3 | Recompute the score with `full_score`; if `hardBreaks > 0` and `conflicts` is empty, add conflicts (enforces FR-RULE-10) |
| `save_plan.py` | SF state 4 | Write `Plans` version n+1 (conditional put); for RSVP, append the new guests to `Weddings` in the same `TransactWriteItems`; archive the export CSV to S3; return the plan JSON |
| `lock.py` | `POST /lock` | Set or clear the lock, move the guest to `tableId`, rescore, save version n+1, return the plan; 409 if the move breaks a hard rule (no full re-solve, built, OQ-7) |
| `get_plan.py` | `GET /plan/{weddingId}` | Latest plan (`ScanIndexForward=False, Limit=1`) |
| `explain.py` | `GET /explain/{weddingId}/{guestId}` | `solver.api.explain` on the latest plan |
| `seat.py` | `GET /seat/{weddingId}?name=` | Case-insensitive substring match; at least 2 characters; at most 10 results; return `[{name, tableId}]` only (built, OQ-6) |
| `get_wedding.py` | `GET /weddings/{weddingId}` | Agreed (OQ-3): `{weddingId, hallId, guests}` so the planner can show names after a refresh or sample load |
| `parse_rule.py` (P2) | `POST /parse-rule` | Bedrock text → rule JSON; validate; regex fallback |

### 5.2 Packaging

- SAM `CodeUri: ../backend/`, handlers referenced as `handlers.<module>.handler`. The `solver` package sits next to `handlers`, so it ships in the same zip.
- `infra/build.ps1` copies `data/sample_wedding.csv` and `data/halls/*.json` into `backend/handlers/_data/` (gitignored), then runs `sam build`. Handlers read halls from `_data/halls/{hallId}.json`.
- No third-party runtime dependencies (`boto3` is in the Lambda runtime). `requirements.txt` is empty or absent.

### 5.3 Error handling

- Expected errors raise `UserError(status, message, detail)`, mapped to `{error, detail?}` with 400/404/409.
- Unexpected exceptions are logged with the stack trace to CloudWatch; the client gets `500 {error: "Something went wrong. Please try again."}`.
- Inside the state machine, a Lambda raises; the Catch routes to a `Fail` state whose cause carries the message (see [`ARCHITECTURE.md` §4](ARCHITECTURE.md#4-step-functions-state-machine)).

---

## 6. Storage

### 6.1 DynamoDB

**`Weddings`** (PK `weddingId` S)

| Attribute | Type | Example |
|---|---|---|
| `weddingId` | S | `w_ab12cd` |
| `hallId` | S | `lawn_tent` |
| `guestsJson` | S | JSON array of normalised guests (about 60 KB for 400) |
| `guestCount` | N | 400 |
| `source` | S | `sample` / `csv` |
| `warningsJson` | S | JSON array of import warnings |
| `createdAt` | S | ISO 8601 UTC |

**`Plans`** (PK `weddingId` S, SK `version` N)

| Attribute | Type | Example |
|---|---|---|
| `weddingId` | S | `w_ab12cd` |
| `version` | N | 3 |
| `planJson` | S | the plan JSON from the contract, **as a string** (avoids the float `TypeError`) |
| `reason` | S | `solve` / `rsvp` / `lock` |
| `createdAt` | S | ISO 8601 UTC |

- **Read latest:** `Query(KeyConditionExpression=weddingId=:w, ScanIndexForward=False, Limit=1)`.
- **Write:** `PutItem` with `ConditionExpression="attribute_not_exists(version)"`; on `ConditionalCheckFailedException`, read the latest again, set version + 1, retry **once**.
- Size: a 400-guest plan is about 30 to 60 KB, well under 400 KB. Above that, store the JSON in S3 and keep the key.

### 6.2 S3

One private bucket (block all public access, SSE-S3). Keys: `uploads/{weddingId}.json`, `exports/{weddingId}/v{version}.csv`. Server-side writes only. The browser never uploads to S3 directly (8.5 fallback adopted from the start).

---

## 7. Configuration

| Variable | Where | Value |
|---|---|---|
| `VITE_API_URL` | Amplify env, `frontend/.env.local` | HTTP API invoke URL (stack output `ApiUrl`), no trailing slash |
| `VITE_USE_MOCKS` | Amplify env, `.env.local` | `true` while building on mocks; `false` after Fri 9 PM |
| `WEDDINGS_TABLE`, `PLANS_TABLE`, `BUCKET` | Lambda env (SAM `Globals`) | `!Ref` to the resources |
| `ALLOWED_ORIGIN` | Lambda env | Amplify URL (for the proxy-response CORS header) |
| `SOLVER_TIME_LIMIT_S`, `SOLVER_MAX_STEPS` | Lambda env | `8`, `20000` (handlers pass them to the solver as arguments) |
| `BEDROCK_MODEL_ID`, `BEDROCK_REGION` | Lambda env (P2) | any enabled text model in `ap-southeast-2` only (the project can't call other Regions, ADR-011) |
| `AmplifyOrigin` | SAM parameter | e.g. `https://main.d123.amplifyapp.com`, used in `CorsConfiguration` |

---

## 8. Coding standards

- **Python:** Black (line length 100), Ruff (`E,F,I,B,UP`), type hints on public functions, pytest. Run `black backend; ruff check backend; pytest backend` before each PR.
- **TypeScript:** Prettier defaults, ESLint (`eslint:recommended`, `@typescript-eslint/recommended`, `react-hooks`). Run `npm run lint; npm run test` before each PR.
- **Git:** `.gitattributes` with `* text=auto eol=lf`. Branches `lane-a-backend`, `lane-b-solver`, `lane-c-frontend`. Small PRs at each checkpoint. **No AI co-author or "Generated with" lines** in commits or PR descriptions.
- **Contract types:** `frontend/src/api/types.ts` and the solver's output dicts must match [`contract.md`](contract.md) field for field.

---

## 9. Performance budgets

| Step | Budget |
|---|---|
| Hall load + warmth | < 10 ms |
| Greedy start, 400 guests | < 0.5 s |
| Annealing | ≤ 8 s or 20,000 steps, whichever comes first |
| Solver total (CLI, 400 guests) | **< 10 s** |
| `/solve` end to end (warm) | < 12 s; must stay < 30 s (HTTP API limit) |
| Lambda cold start | ≈ 1 s; pre-warm before recording |
| `GET /plan`, `/explain`, `/seat` (warm) | < 1 s |
| Hall map render, 400 guests | < 100 ms; tables only |

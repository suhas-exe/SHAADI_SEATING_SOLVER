# Software Requirements Specification (SRS)

**Product:** Shaadi Seating Solver · **Version:** 1.0 · **Last updated:** 17 Dec 2026
**Source of truth:** [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md). If this document and the abstract disagree, the abstract wins. Data and API formats are frozen in [`contract.md`](contract.md).

Structure loosely follows ISO/IEC/IEEE 29148. Every requirement has an ID. Section 7 traces each one to tests ([`TEST_PLAN.md`](TEST_PLAN.md)) and to the owning lane.

---

## 1. Introduction

### 1.1 Purpose
This document states **what** the system must do, precisely enough for three developers (and their AI coding sessions) to build in parallel and for testers to verify. **How** to build it is in [`TRD.md`](TRD.md) and [`ARCHITECTURE.md`](ARCHITECTURE.md).

### 1.2 Scope
Shaadi Seating Solver is a web app that seats up to about 400 wedding guests (hard limit 600) at tables in one of 3 hall templates. It enforces hard rules (capacity, keep-apart, accessibility, child supervision), optimises soft rules (family together, warm seats for elderly guests, bride/groom sides), re-plans late RSVPs with minimal change, explains every seat, and lets guests find their table from a phone. It runs on AWS serverless services in one account in **ap-southeast-2**.

### 1.3 Definitions

| Term | Meaning |
|---|---|
| **Wedding** | One event's guest list and hall choice, identified by a random `weddingId` (e.g. `w_ab12cd`) |
| **Hall template** | A JSON file describing the hall size, features (door, heater, exit, stage) and tables |
| **Warmth** | A per-table number from 0 (coldest) to 1 (warmest): closeness to the nearest heater minus closeness to the nearest door, scaled 0 to 1, computed once when the hall loads |
| **Accessible table** | A table with `accessible: true` in the hall template; the only tables where wheelchair users may sit |
| **Hard rule** | A rule that must never be broken in a returned plan (penalty 1000 per breach) |
| **Soft rule** | A preference that the solver minimises (smaller penalties) |
| **Hard break** | One breach of a hard rule; `score.hardBreaks` counts them |
| **Plan** | A mapping from guest to table, plus locks, score, moved list and conflicts; stored with an increasing `version` |
| **Lock** | A pin of a guest to a table; locked guests are placed first and never moved by the solver |
| **Move** | An existing guest whose table changes when re-solving after a late RSVP |
| **Late RSVP** | A family added after a plan exists; seated with at most 5 moves |
| **Conflict** | A named set of clashing rules with a plain-English suggested fix, returned when hard breaks can't reach 0 |
| **Lane A/B/C** | Backend and AWS (Prateek) / solver and data (Suhas) / frontend (Jenny) |

### 1.4 References
[`PRD.md`](PRD.md), [`TRD.md`](TRD.md), [`ARCHITECTURE.md`](ARCHITECTURE.md), [`contract.md`](contract.md), [`TEST_PLAN.md`](TEST_PLAN.md), [`DECISIONS.md`](DECISIONS.md).

---

## 2. Overall description

### 2.1 Product perspective
A new, standalone product. React single-page app on Amplify Hosting; API Gateway HTTP API; Step Functions Express workflow (Validate → Solve → CheckRules → SavePlan) of Python Lambdas; DynamoDB tables `Weddings` and `Plans`; S3 bucket for uploads and exports. See [`ARCHITECTURE.md`](ARCHITECTURE.md).

### 2.2 User classes
| Class | Access | Main functions |
|---|---|---|
| Planner | Anyone with the planner URL (`/w/:weddingId`, see TRD) | Import, solve, explain, RSVP, lock/move, export |
| Guest | Anyone with the seat URL (`/seat/:weddingId`) | Name search only; sees names and tables, nothing else |

There are no accounts and no login (out of scope).

### 2.3 Operating environment
- Browsers: current Chrome, Edge, Safari, Firefox on desktop; Chrome on Android and Safari on iOS for the seat page.
- Backend: AWS Lambda Python 3.12 (3.11 acceptable), region ap-southeast-2.
- Developer machines: Windows with PowerShell, Python 3.12, Node 20 LTS, AWS CLI v2, AWS SAM CLI.

### 2.4 Constraints
- C-1 The solver uses the **Python standard library only** (no numpy, no OR-Tools, no boto3 inside `backend/solver/`).
- C-2 Only free-tier-eligible AWS services; Bedrock is optional (P2).
- C-3 One AWS account (Prateek's), region **ap-southeast-2**.
- C-4 No authentication.
- C-5 The data and API contract ([`contract.md`](contract.md)) is frozen; changes need team agreement.
- C-6 API calls must finish within the API Gateway HTTP API limit of 30 s.
- C-7 Build target Sat 19 Dec 2026 12:00 IST; submission by Sun 20 Dec 2026 18:00 IST.

### 2.5 Assumptions and dependencies
- Halls hold about 450 seats in tables of 8 and 10, with accessible tables near the exit.
- The sample list has 400 guests, about 60 families, 12 wheelchair users and 6 keep-apart pairs, with a mix of sides and ages.
- A late RSVP may move at most 5 existing guests.
- AWS Builder Center student verification is done (mandatory for prize eligibility).

---

## 3. Functional requirements

"Shall" = mandatory for the feature's priority. Priority is the feature priority from the PRD (P0 / P1 / P2).

### 3.1 Guest list import (feature 1, P0)
| ID | Requirement |
|---|---|
| FR-IMP-1 | The system shall accept a UTF-8 CSV with a header row containing `guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp`. |
| FR-IMP-2 | The system shall strip a leading BOM, decode with `utf-8-sig` and fall back to `cp1252`. The browser parses the file with PapaParse and sends rows as JSON. |
| FR-IMP-3 | The system shall reject a file with missing columns, listing every missing column by name, and shall ignore unknown columns. |
| FR-IMP-4 | The system shall normalise values case-insensitively (yes/y/true/1 → yes), apply defaults to blanks, and return per-row warnings. |
| FR-IMP-5 | The system shall report each invalid row with its row number and a plain message (e.g. "Row 37: side must be bride or groom"). |
| FR-IMP-6 | The system shall ignore a `keep_apart_with` link to a guest that does not exist and add a warning. |
| FR-IMP-7 | A "Load sample wedding" control shall create a wedding from the 400-guest sample bundled on the server (`{hallId, sample:true}`), with no file needed. |
| FR-IMP-8 | Validation shall stop early when guests exceed seats, with a message such as "420 guests, 400 seats. Add 2 tables of 10". |
| FR-IMP-9 | Guests with `rsvp = no` shall be kept in the list but not seated. **PROPOSED — needs team agreement** ([contract.md OQ-10](contract.md#9-open-questions)). |

### 3.2 Hall map (feature 2, P0)
| ID | Requirement |
|---|---|
| FR-MAP-1 | The system shall offer 3 hall templates, one of which is `lawn_tent`. |
| FR-MAP-2 | The UI shall draw the hall in SVG: tables at their `x, y`, and features (door, heater, exit, stage) as icons. |
| FR-MAP-3 | Each table shall be filled with a colour on a warm-to-cold scale by its warmth, with a legend. |
| FR-MAP-4 | Each table shall show its occupancy as seated/capacity (e.g. `8/10`). |
| FR-MAP-5 | Accessible tables shall be visibly marked. |
| FR-MAP-6 | Warmth shall be computed once per hall load, not per solve step. |

### 3.3 Rule engine (feature 3, P0)
| ID | Rule | Type | Penalty |
|---|---|---|---|
| FR-RULE-1 | Table capacity | Hard | 1000 per extra guest |
| FR-RULE-2 | Keep apart | Hard | 1000 per pair at one table |
| FR-RULE-3 | Wheelchair only at accessible tables | Hard | 1000 per guest |
| FR-RULE-4 | Child shares a table with an adult of their family | Hard | 1000 per child |
| FR-RULE-5 | Keep family together | Soft | 10 per extra table a family is split over |
| FR-RULE-6 | Elderly in warm seats | Soft | 20 × (1 − warmth) per elderly guest |
| FR-RULE-7 | Bride and groom sides on their own halves | Soft | 2 per guest on the wrong half |
| FR-RULE-8 | Late RSVP move cost (only when re-solving) | Soft | 15 per moved existing guest; hard cap 5 moves |

| ID | Requirement |
|---|---|
| FR-RULE-9 | The score shall report `hardBreaks` (count of hard breaches), `soft` (sum of soft penalties) and `familiesTogether` (families seated entirely at one table). |
| FR-RULE-10 | A returned plan shall never contain hard breaks unless `conflicts` is non-empty: never a silent bad plan. |

### 3.4 Solver (feature 4, P0)
| ID | Requirement |
|---|---|
| FR-SOLVE-1 | Locked guests shall be placed first. Then the greedy start shall place guests in this order: wheelchair users (accessible tables only), keep-apart pairs, elderly (warmest tables), families from largest to smallest (whole family at one table if it fits, otherwise neighbouring tables), then everyone else. |
| FR-SOLVE-2 | Simulated annealing shall run for at most **20,000 steps or 8 seconds**, whichever comes first. |
| FR-SOLVE-3 | Each step shall either move one guest to a table with a free seat or swap two guests. It shall be kept if the score drops, otherwise with probability `exp(-delta / T)`. |
| FR-SOLVE-4 | The solver shall use a fixed seed, `random.Random(42)`, so that the same input gives the same plan. |
| FR-SOLVE-5 | Scoring shall be incremental: only the (at most) 2 tables a step touches are rescored. |
| FR-SOLVE-6 | If hard breaks remain, the solver shall restart from a new greedy order up to 3 times. |
| FR-SOLVE-7 | The solver shall detect infeasible input upfront: seats < guests, accessible seats < wheelchair users, and keep-apart pairs inside one family that must sit together. |
| FR-SOLVE-8 | If hard breaks are still above 0 at the end, the solver shall return the best plan plus `conflicts` naming the rules and giving a suggested fix ("Add 1 table of 10", "Mark T12 as accessible"). |
| FR-SOLVE-9 | The solver shall be runnable locally: `python -m solver data/sample_wedding.csv data/halls/lawn_tent.json`. |
| FR-SOLVE-10 | The UI shall show a score card with hard breaks, soft score and families together. |

### 3.5 Late RSVP, minimal change (feature 5, P0)
| ID | Requirement |
|---|---|
| FR-RSVP-1 | The UI shall provide a form to add a family (one or more guests with the CSV fields). |
| FR-RSVP-2 | Re-solving shall start from the latest saved plan and put the new family into empty seats first. |
| FR-RSVP-3 | Only if the family does not fit shall existing guests move, at a cost of 15 per moved guest and a hard cap of 5 moved guests. Locked guests never move. |
| FR-RSVP-4 | The response shall list moved existing guests in `moved`. |
| FR-RSVP-5 | The UI shall show a banner "X guests moved, all rules met" and highlight the moved guests. |
| FR-RSVP-6 | If the family cannot be seated within 5 moves without hard breaks, the system shall return a conflict suggesting "Add 1 table" instead. |

### 3.6 Explain every seat (feature 6, P0)
| ID | Requirement |
|---|---|
| FR-EXPL-1 | `GET /explain/{weddingId}/{guestId}` shall return the guest's table and a list of reasons. |
| FR-EXPL-2 | Reasons shall cover each rule satisfied or broken at the guest's table in plain English, e.g. "Warm zone (warmth 0.82)", "2 tables from the exit", "Sitting with 5 of 6 Sharma family members". For keep-apart, a reason shall state how far apart the pair sits (e.g. "4 tables away from Mohan Verma"). |
| FR-EXPL-3 | Clicking a guest in the UI shall open a panel with these reasons. |
| FR-EXPL-4 | When `conflicts` is non-empty, the UI shall show each clashing rule in plain words with its suggested fix. |

### 3.7 Lock and drag (feature 7, P1)
| ID | Requirement |
|---|---|
| FR-LOCK-1 | `POST /lock {weddingId, guestId, tableId}` shall pin the guest to `tableId`; `tableId: null` shall unlock. |
| FR-LOCK-2 | Locked guests shall never move during solve or late RSVP. |
| FR-LOCK-3 | The UI shall let a planner move a guest by drag and drop **or** a "Move to table" dropdown (fallback), and shall warn immediately, before saving, if the move would break a hard rule. |
| FR-LOCK-4 | Locked guests shall be visibly marked (pin icon). |

### 3.8 Find your seat (feature 8, P1)
| ID | Requirement |
|---|---|
| FR-SEAT-1 | The app shall serve `/seat/:weddingId` as a deep link. |
| FR-SEAT-2 | The planner view shall show a QR code for the seat URL, built from `window.location.origin`. |
| FR-SEAT-3 | `GET /seat/{weddingId}?name=` shall return only `[{name, tableId}]` for matching guests. |
| FR-SEAT-4 | The seat page shall show the table and highlight its spot on the hall map. |
| FR-SEAT-5 | The seat page shall be usable on a phone (single column, large tap targets). |

### 3.9 Rules in plain language (feature 9, P2)
| ID | Requirement |
|---|---|
| FR-NLP-1 | `POST /parse-rule {weddingId, text}` shall turn a sentence into a structured rule using Amazon Bedrock. |
| FR-NLP-2 | The rule shall be shown to the planner for confirmation before it's saved. |
| FR-NLP-3 | If Bedrock is unavailable, a regex parser shall handle "keep X away from Y" and "keep X with Y". |

### 3.10 Save and export (feature 10, P0 save / P1 export)
| ID | Requirement |
|---|---|
| FR-SAVE-1 | Every solve, RSVP and lock shall save a new plan version. |
| FR-SAVE-2 | The plan shall survive a page refresh: the `weddingId` is in the URL and the UI loads `GET /plan/{weddingId}`. |
| FR-SAVE-3 | The planner shall be able to download the plan as CSV. (P1) |
| FR-SAVE-4 | The UI shall support `?demo=offline`, loading a precomputed plan bundled in the frontend with no backend calls. |

---

## 4. External interface requirements

### 4.1 User interface
| ID | Requirement |
|---|---|
| UI-1 | Planner screen: hall map (left / top) and side panel (right / below) with score card, guest search, guest details, RSVP form and conflicts. |
| UI-2 | Below 768 px wide, the side panel stacks under the map. |
| UI-3 | The map draws tables only; guest names appear on hover or in the side panel, never as 400 SVG text labels. |
| UI-4 | All errors appear in plain language; raw stack traces are never shown. |
| UI-5 | Moved guests and their tables are highlighted (pulse or flash) after a late RSVP. |

### 4.2 Software interfaces (API)
The REST endpoints, request bodies and responses are defined in [`contract.md` §3](contract.md#3-api-contract). All errors return `{error: "plain message", detail?: ...}` with a 4xx or 5xx status.

### 4.3 Data interfaces
The guest CSV, hall template JSON and plan JSON formats are defined in [`contract.md` §2](contract.md#2-data-formats).

---

## 5. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-PERF-1 | Performance | The solver shall seat the 400-guest sample in **under 10 s** with **0 hard breaks**; annealing is time-boxed to **8 s**. |
| NFR-PERF-2 | Performance | Every API call shall complete within 30 s (HTTP API limit). Lambda timeout is 29 s and memory 1024 MB. |
| NFR-PERF-3 | Performance | `GET /plan`, `GET /explain` and `GET /seat` shall respond in under 1 s when warm. |
| NFR-PERF-4 | Performance | The hall map shall stay responsive (no visible lag on hover/click) with 400 guests seated. |
| NFR-DET-1 | Determinism | The same input (guests, hall, locks, previous plan) shall produce the same plan. |
| NFR-REL-1 | Reliability | The system shall never return a plan with hard breaks without `conflicts` (see FR-RULE-10). |
| NFR-REL-2 | Reliability | Concurrent saves shall not overwrite a version (conditional put, retry once). |
| NFR-REL-3 | Availability | The demo shall be recordable with the backend down via `?demo=offline`. |
| NFR-USE-1 | Usability | The seat page shall work on a phone; planner layout stacks below 768 px. |
| NFR-USE-2 | Usability | Warmth shall not be shown by colour alone: a legend plus a numeric warmth on hover or in the panel. |
| NFR-SEC-1 | Security | No AWS keys or secrets in the repo; `.gitignore` covers `.env*`, `.aws/` and secrets in `samconfig.toml`. |
| NFR-SEC-2 | Security | IAM uses SAM policy templates scoped to each resource, never `*` on everything. |
| NFR-SEC-3 | Privacy | `/seat` returns names and table IDs only: no side, age, wheelchair or keep-apart data. |
| NFR-SEC-4 | Security | CORS allows only the Amplify URL and `http://localhost:5173`, methods GET/POST/OPTIONS, header `content-type`. |
| NFR-SEC-5 | Security | `weddingId` is random and generated server-side with a cryptographic RNG. |
| NFR-COST-1 | Cost | The stack runs within the free tier; a $5 budget alert is set on day 1; DynamoDB is on-demand; the stack is deleted after judging. |
| NFR-CAP-1 | Capacity | The system supports up to 600 guests; a stored plan stays under the 400 KB DynamoDB item limit (a 400-guest plan is about 30 to 60 KB). |
| NFR-MAINT-1 | Maintainability | Python formatted with Black and linted with Ruff; TypeScript with Prettier and ESLint; configs committed on day 1. |
| NFR-MAINT-2 | Maintainability | The solver package has no AWS imports and is unit-testable on its own. |
| NFR-PORT-1 | Portability | All developer commands work in Windows PowerShell; line endings are normalised with `.gitattributes` (`* text=auto eol=lf`). |

---

## 6. Data requirements

| Store | Key | Contents | Notes |
|---|---|---|---|
| DynamoDB `Weddings` | PK `weddingId` | hallId, guests (JSON string), createdAt | One item per wedding |
| DynamoDB `Plans` | PK `weddingId`, SK `version` (number) | `planJson` (the plan JSON as a string), createdAt, reason (`solve` / `rsvp` / `lock`) | Latest = query with `ScanIndexForward=False, Limit=1` |
| S3 bucket | `uploads/{weddingId}.csv`, `exports/{weddingId}/v{n}.csv` | Raw CSV uploads and exports | Upload via S3 is optional; rows can be sent as JSON instead |

Detailed item shapes are in [`TRD.md` §6](TRD.md#6-storage).

---

## 7. Traceability matrix

| Feature | Priority | Requirements | Tests ([`TEST_PLAN.md`](TEST_PLAN.md)) | Lane |
|---|---|---|---|---|
| 1 Guest list import | P0 | FR-IMP-1…9 | UT-IMP-01…09, HT-08, API-01, API-02, FE-02, FE-03, E2E-01 | B (parsing/validation), A (handler), C (upload UI) |
| 2 Hall map | P0 | FR-MAP-1…6 | UT-WARM-01, UT-WARM-02, FE-04, E2E-02 | B (templates, warmth), C (SVG) |
| 3 Rule engine | P0 | FR-RULE-1…10 | UT-RULE-01…08, UT-SCORE-01, ST-SOLVE-07 | B |
| 4 Solver | P0 | FR-SOLVE-1…10 | ST-SOLVE-01…08, HT-01, SF-01, SF-02, SF-03, API-03, FE-05, FE-16, E2E-03 | B (solver), A (workflow), C (score card) |
| 5 Late RSVP | P0 | FR-RSVP-1…6 | ST-RSVP-01…04, ST-LOCK-02, API-04, FE-07, E2E-05 | B, A, C |
| 6 Explain | P0 | FR-EXPL-1…4 | ST-EXPL-01, ST-EXPL-02, API-07, FE-06, FE-08, E2E-04 | B, A, C |
| 7 Lock and drag | P1 | FR-LOCK-1…4 | ST-LOCK-01, ST-LOCK-02, HT-07, API-05, FE-09, E2E-06 | B, A, C |
| 8 Find your seat | P1 | FR-SEAT-1…5 | HT-09, API-08, FE-10, FE-14, E2E-07, MOB-01 | A, C |
| 9 Rules in plain language | P2 | FR-NLP-1…3 | API-09, FE-15 | A (Lambda), B (regex), C (UI) |
| 10 Save and export | P0/P1 | FR-SAVE-1…4 | HT-02, HT-03, HT-04, API-06, FE-11, FE-12, FE-13, E2E-08 | A, C |
| Non-functional | — | NFR-* | ST-SOLVE-01/02, HT-05, HT-06, API-10, API-11, FE-01, MOB-01 | All |

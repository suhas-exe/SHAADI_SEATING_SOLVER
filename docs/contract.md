# Data and API contract

**Status:** FROZEN (sections 5 and 6 of [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md)) · **Owner:** Prateek (lane A) · **Last updated:** 18 Dec 2026

All three lanes build to this file. The solver's output (lane B), the handlers (lane A), and the frontend types and mocks (lane C) must match it field for field.

How to read it:
- Text under **"Frozen"** headings is copied from the abstract and is the authority.
- **Clarifications** explain the frozen text without changing it.
- Items marked **PROPOSED** fill gaps. Use the proposed default unless the team agrees otherwise in section 9, then update this file.

---

## 1. Change control

1. Nobody renames, removes or retypes a frozen field on their own.
2. A change is agreed in the team chat first (all 3 people).
3. Prateek then updates this file **and** `BUILD_ABSTRACT.md` sections 5–6 in the **same PR**, and the affected lanes update their types and mocks in their next PR.
4. **Additive** changes (a new optional field or a new endpoint) still go through steps 2–3, but don't break existing clients.

---

## 2. Data formats

### Frozen: guest CSV (UTF-8, header row required)

```
guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp
G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes
G002,Raju Verma,VERMA_2,groom,adult,no,G117,yes
```
- `side`: bride | groom. `age_group`: child | adult | elderly. `wheelchair`: yes | no.
- `keep_apart_with`: guest_ids separated by `;`. `rsvp`: yes | no | late.

### 2.1 Guest data dictionary (clarification)

| Column | Type | Required | Allowed / format | Normalisation | Blank → |
|---|---|---|---|---|---|
| `guest_id` | string | yes | unique, e.g. `G001` | trim | **error** |
| `name` | string | yes | any | trim | **error** |
| `family_group` | string | no | e.g. `SHARMA_1` | trim, upper-case | `SOLO_<guest_id>` |
| `side` | enum | yes | `bride`, `groom` | lower-case | **error** |
| `age_group` | enum | no | `child`, `adult`, `elderly` | lower-case | `adult` + warning |
| `wheelchair` | enum | no | `yes`, `no` | yes/y/true/1 → `yes`; no/n/false/0 → `no` | `no` |
| `keep_apart_with` | string | no | ids joined by `;` | split, trim; unknown id → ignored + warning; symmetric | empty |
| `rsvp` | enum | no | `yes`, `no`, `late` | lower-case | `yes` |

- **Enums:** a blank value gets the default above; a **non-blank** value outside the allowed list is a row error naming the row and field, e.g. `age_group must be child, adult or elderly (got 'teen')`. It is never silently defaulted. Uploads with such rows get a 400.
- **Encoding:** strip the BOM; decode `utf-8-sig`, fall back to `cp1252`. The browser parses with PapaParse.
- **Header:** missing columns → error listing all of them; unknown columns are ignored.
- **Row numbers:** the header is row 1, so the first guest is row 2 (OQ-12, agreed).
- **Guest objects in the API (agreed, OQ-16):** JSON objects whose keys are the CSV column names and whose values are strings, exactly as PapaParse produces them. The server normalises. Example: `{"guest_id":"G001","name":"Kamla Devi Sharma","family_group":"SHARMA_1","side":"bride","age_group":"elderly","wheelchair":"no","keep_apart_with":"","rsvp":"yes"}`.

### Frozen: hall template JSON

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

### 2.2 Hall data dictionary (clarification)

| Field | Type | Notes |
|---|---|---|
| `id` | string | File name without `.json`; ids (built, OQ-11): `lawn_tent`, `banquet_hall`, `rooftop_terrace` |
| `name` | string | Shown in the hall picker |
| `width`, `height` | number | SVG user units; origin top-left, y grows downward |
| `features[].type` | enum | `door`, `heater`, `exit`, `stage` |
| `features[].x`, `.y` | number | Position |
| `tables[].id` | string | `T1`, `T2`, … unique per hall |
| `tables[].x`, `.y` | number | Table centre |
| `tables[].seats` | int | 8 or 10 |
| `tables[].accessible` | bool | Wheelchair users may only sit here |

Warmth formula (built, OQ-4): defined in [`TRD.md` §3.3](TRD.md#33-warmth-computed-once-per-hall-load-oq-4).

### Frozen: plan JSON (stored and returned)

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

### 2.3 Plan data dictionary (clarification)

| Field | Type | Meaning |
|---|---|---|
| `weddingId` | string | `w_` + random id |
| `version` | int | Starts at 1; +1 on every solve, RSVP or lock (built, OQ-8) |
| `assignments` | object | `guest_id → table_id` for every seated guest (`rsvp` ≠ `no`, OQ-10) |
| `locked` | string[] | Guest ids pinned by the planner; their table is in `assignments` |
| `score.hardBreaks` | int | Number of hard-rule breaches (0 in any plan without conflicts) |
| `score.soft` | number | Sum of soft penalties, 1 decimal |
| `score.familiesTogether` | int | Families of 2 or more seated entirely at one table |
| `moved` | string[] | Existing guests whose table changed in **this** RSVP (≤ 5); `[]` after solve and lock |
| `conflicts` | Conflict[] | Empty unless hard rules can't all be met. Shape agreed (OQ-1) below |

**Conflict (agreed, OQ-1)**
```json
{
  "rule": "keep_apart",
  "guestIds": ["G002", "G117"],
  "tableId": "T9",
  "message": "Raju Verma and Mohan Verma must be kept apart but both sit at T9.",
  "suggestedFix": "Move Mohan Verma to T11 (free seat, no clash)."
}
```
`rule` is one of `capacity`, `keep_apart`, `wheelchair`, `child_adult`, `rsvp_move_cap`, `infeasible_input`. `tableId` may be `null`.

### 2.4 Rules

### Frozen: rules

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

Clarifications: "an adult of their family" also counts `elderly` guests (built, OQ-13). Bride's half = left (`x < width/2`), groom's half = right (built, OQ-5).

---

## 3. API contract

### Frozen: endpoints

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

### Additive endpoint (OQ-3, agreed)

| Method + path | Body / query | Returns |
|---|---|---|
| `GET /weddings/{weddingId}` | none | `{weddingId, hallId, guests:[...normalised guest objects]}` |

Why: after a refresh or a "Load sample wedding", the planner UI has only `weddingId` and the plan, which hold no names, families or hall. The public seat page does **not** use this endpoint; it gets the hall id from its URL (`/seat/{weddingId}?hall=lawn_tent`).

### 3.1 Conventions

- **Base URL:** the HTTP API invoke URL (stack output `ApiUrl`), set as `VITE_API_URL`. Region ap-southeast-2.
- **Content type:** `application/json` both ways, UTF-8.
- **Ids:** `weddingId` = `w_` + 8 lowercase alphanumerics from a cryptographic RNG (built, OQ-15; the frozen example `w_ab12cd` stays valid in mocks).
- **Path parameters** are URL-encoded by the client.

### 3.2 Step Functions response envelope (`/solve`, `/rsvp`)

When `/solve` and `/rsvp` use the native `StartSyncExecution` integration, API Gateway returns **HTTP 200** with the execution result, not the plan itself:

```json
{
  "executionArn": "arn:aws:states:ap-southeast-2:...:express:...",
  "status": "SUCCEEDED",
  "output": "{\"weddingId\":\"w_ab12cd\",\"version\":4, ...}"
}
```
```json
{
  "executionArn": "...",
  "status": "FAILED",
  "error": "InfeasibleInput",
  "cause": "{\"errorMessage\":\"420 guests, 400 seats. Add 2 tables of 10.\",\"errorType\":\"InfeasibleInput\"}"
}
```

The frontend client **must** unwrap this: on `SUCCEEDED`, use `JSON.parse(output)` as the plan; otherwise raise a plain error from `cause.errorMessage` (or `error`). Under the direct-Lambda fallback (abstract 8.3), the same routes return the plan JSON or the error envelope directly. The client handles both, so the fallback needs no frontend change.

### 3.3 Endpoint details and examples

#### `POST /weddings`
Request (upload):
```json
{"hallId": "lawn_tent", "guests": [{"guest_id": "G001", "name": "Kamla Devi Sharma", "family_group": "SHARMA_1", "side": "bride", "age_group": "elderly", "wheelchair": "no", "keep_apart_with": "", "rsvp": "yes"}]}
```
Request (sample): `{"hallId": "lawn_tent", "sample": true}`
200: `{"weddingId": "w_ab12cd"}`, plus `"warnings"` when any row was accepted with a default (OQ-12, agreed): `"warnings": [{"row": 14, "field": "keep_apart_with", "message": "keep_apart_with G999 not found; ignored"}]`. Warnings have the same `{row, field, message}` shape as errors. The handler passes the importer's list through unchanged and leaves the key out when the list is empty.
400 (bad rows):
```json
{"error": "3 rows have problems. Fix them and upload again.",
 "detail": [{"row": 37, "field": "side", "message": "side must be bride or groom (got 'B')"},
            {"row": 52, "field": "guest_id", "message": "duplicate guest_id G051"},
            {"row": 90, "field": "name", "message": "name is required"}]}
```

**Import messages (OQ-12, agreed by A, B and C).** The importer (lane B) and the browser pre-check (lane C) use this wording exactly. `G051`, `G999`, `G001` and the values in quotes are filled in from the row.

| Kind | `field` | `message` |
|---|---|---|
| error | `guest_id` | `guest_id is required` |
| error | `guest_id` | `duplicate guest_id G051` |
| error | `name` | `name is required` |
| error | `side` | `side is required` |
| error | `side` | `side must be bride or groom (got 'B')` |
| error | `age_group` | `age_group must be child, adult or elderly (got 'teen')` |
| error | `wheelchair` | `wheelchair must be yes or no (got 'maybe')` |
| error | `rsvp` | `rsvp must be yes, no or late (got 'maybe')` |
| warning | `age_group` | `age_group is blank; using adult` |
| warning | `keep_apart_with` | `keep_apart_with G999 not found; ignored` |
| warning | `keep_apart_with` | `keep_apart_with G001 is the guest themself; ignored` |

Errors reject the whole upload with a 400; warnings are returned with the 200.
400 (header): `{"error": "Missing columns: side, rsvp"}` · 400 (hall): `{"error": "Unknown hall 'garden'"}`

#### `POST /solve`
Request: `{"weddingId": "w_ab12cd"}` → plan JSON (via the envelope in §3.2). `moved` is `[]`.
Errors: unknown wedding → "Wedding w_ab12cd not found." (404 in fallback mode); infeasible input → "420 guests, 400 seats. Add 2 tables of 10." (422 in fallback mode).

#### `POST /rsvp`
Request:
```json
{"weddingId": "w_ab12cd",
 "guests": [{"guest_id": "G401", "name": "Suresh Sharma", "family_group": "SHARMA_9", "side": "bride", "age_group": "adult", "wheelchair": "no", "keep_apart_with": "", "rsvp": "late"}]}
```
Returns the plan JSON with `moved` filled in (`length ≤ 5`). New guest ids must not clash with existing ones (400).
**Agreed (OQ-14):** if the family can't be seated within 5 moves, the response is the **previous** plan (same version), `moved: []`, and one conflict `{rule: "rsvp_move_cap", suggestedFix: "Add 1 table of 10"}`. The family is not saved.

#### `POST /lock`
Request: `{"weddingId": "w_ab12cd", "guestId": "G010", "tableId": "T4"}`; `tableId: null` unlocks.
Returns the plan JSON (new version) with the guest at `tableId` and in `locked`.
**Built (OQ-7):** no full re-solve; the guest is moved and the plan rescored. 409 if the move would break a hard rule (`{"error": "T4 is full (10/10).", "detail": {"rule": "capacity"}}`).

#### `GET /plan/{weddingId}`
200: the latest plan JSON. 404: `{"error": "No plan yet. Click Solve."}` or `{"error": "Wedding w_ab12cd not found."}`

#### `GET /explain/{weddingId}/{guestId}`
200:
```json
{"guestId": "G001", "tableId": "T4",
 "reasons": ["Table T4 (10 seats, 9 taken)", "Warm zone (warmth 0.82)", "Sitting with 5 of 6 Sharma family members", "On the bride's side of the hall"]}
```
Reasons are strings (frozen). OQ-2 is decided: they stay strings, and the optional `{"rule", "met", "text"}` objects were not built. 404 if the wedding, plan or guest is unknown.

#### `GET /seat/{weddingId}?name=sharma`
200: `[{"name": "Kamla Devi Sharma", "tableId": "T4"}, {"name": "Suresh Sharma", "tableId": "T4"}]` (names and tables only).
**Built (OQ-6):** case-insensitive substring match; at least 2 characters (400 otherwise); at most 10 results; `[]` if none.

#### `POST /parse-rule` (P2)
Request: `{"weddingId": "w_ab12cd", "text": "Keep Raju Verma away from Mohan Verma"}`
200: `{"rule": {"type": "keep_apart", "guestIds": ["G002", "G117"], "text": "Keep Raju Verma away from Mohan Verma"}}`. `type` is `keep_apart` or `keep_together`. The UI shows it for confirmation before anything is saved.
- **400** `{"error": "Couldn't match that sentence to two guests on the list."}` when the sentence isn't understood, a name matches no guest or more than one, or the text is over 200 characters. An empty `text` gets a 400 with an example sentence.
- **404** if the wedding is unknown.
- **Parser:** regex only, via `solver.api.parse_rule_text` (ADR-008). There is no Bedrock call.
- **Saving:** the API still has no "save rule" call. The UI saves a confirmed keep-apart pair by creating the wedding again with the pair added (`POST /weddings`), which gives a new `weddingId` with no plan yet (#18).

---

## 4. Status codes

| Code | When |
|---|---|
| 200 | Success (including Step Functions envelopes, whatever the execution status) |
| 400 | Malformed JSON, missing fields, bad rows or header, unknown `hallId`, duplicate ids, `/seat` query under 2 characters |
| 404 | Unknown wedding, guest, or no plan yet |
| 409 | Lock would break a hard rule; version conflict after one retry |
| 422 | Infeasible input detected upfront (direct-Lambda mode) |
| 500 | Unexpected error: `{"error": "Something went wrong. Please try again."}` |
| 503 / 504 | API Gateway timeout (> 30 s); should not happen with the 8 s solver budget |

## 5. CORS

`CorsConfiguration` on the HTTP API: allowed origins = the Amplify URL and `http://localhost:5173`; methods `GET, POST, OPTIONS`; headers `content-type`. Lambda proxy responses also include `Access-Control-Allow-Origin`.

## 6. Versioning semantics (built, OQ-8)

- `POST /solve`, a successful `POST /rsvp` and `POST /lock` each write version n+1 (the first plan is version 1).
- `GET /plan` always returns the highest version.
- Writes are conditional on the version not existing; on a clash, the server re-reads and retries once, then returns 409.

## 7. Mocks

`frontend/src/mocks/` must contain one file per response shape, matching this contract exactly: `wedding.json` (`POST /weddings`), `wedding_full.json` (`GET /weddings/{id}`), `plan.json` (solve), `plan_rsvp.json` (RSVP with `moved`), `plan_conflicts.json` (non-empty `conflicts`), `explain.json`, `seat.json`, and `offline_plan.json` for `?demo=offline` (a bundle `{wedding, plan, rsvpPlan, explain: {guestId: reasons}}`, built by lane A from a real run). After the solver works, regenerate `plan.json` and `wedding_full.json` from a real run on the sample wedding.

## 8. Rules for each lane

- **Lane B:** `solver.api` returns dicts shaped exactly like the plan JSON (minus `weddingId`/`version`, which the handler adds) and the explain response.
- **Lane A:** handlers add `weddingId` and `version`, never rename fields, and always use the error envelope.
- **Lane C:** `src/api/types.ts` mirrors sections 2–3; mocks pass the same TypeScript types.

## 9. Open questions

Decide these in the team chat on **Thu 17 Dec evening**. Until then, build with the proposed default. ★ = blocks integration on Fri 9 PM. ✅ = agreed by the lanes listed, and the merged code matches. **Built** = no objection was raised, the proposed default was built, and the code was checked against it on Sat 19 Dec.

| ID | Question | Proposed default | Affects |
|---|---|---|---|
| OQ-1 ✅ | Shape of a `conflicts[]` item | **Agreed 18 Dec:** `{rule, guestIds, tableId, message, suggestedFix}` | B, C |
| OQ-2 ✅ | Shape of `reasons[]` | **Built:** strings (as frozen). The optional `{rule, met, text}` upgrade was not built | B, C |
| OQ-3 ✅ | How the planner UI gets guest names and `hallId` after a refresh or sample load | **Agreed 18 Dec:** New `GET /weddings/{weddingId}`; the seat page gets `hall` from its URL | A, C |
| OQ-4 ✅ | Exact warmth formula | **Built:** TRD §3.3: closeness = 1 − d/diagonal, raw = heater − door, min-max scaled | B, C |
| OQ-5 ✅ | Which half is which side | **Built:** Bride = left, groom = right | B |
| OQ-6 ✅ | `/seat` search rules | **Built:** Case-insensitive substring, ≥ 2 chars, ≤ 10 results | A, C |
| OQ-7 ✅ | `/lock` behaviour | **Built:** Moves the guest, no re-solve, 409 on a hard break, `null` unlocks | A, B, C |
| OQ-8 ✅ | Plan versioning | **Built:** Every solve / RSVP / lock = n+1 | A |
| OQ-9 ✅ | API throttling | **Built:** Stage default burst 20, rate 10 req/s | A |
| OQ-10 ✅ | Who is seated by `rsvp` value | **Built:** `yes` and `late` seated; `no` kept but not seated | B |
| OQ-11 ✅ | Ids of the 3 halls | **Built:** `lawn_tent`, `banquet_hall`, `rooftop_terrace` | B, C |
| OQ-12 ✅ | Import feedback | **Agreed 18 Dec:** header = row 1; errors and `warnings[]` are both `{row, field, message}` with the wording in §3.3 `POST /weddings`; non-blank invalid enum values are errors | A, B, C |
| OQ-13 ✅ | Does an elderly relative count as "an adult of their family"? | **Built:** Yes | B |
| OQ-14 ✅ | RSVP that can't fit within 5 moves | **Agreed 18 Dec:** Return the previous plan + `rsvp_move_cap` conflict, family not saved | A, B, C |
| OQ-15 ✅ | `weddingId` format | **Built:** `w_` + 8 random lowercase alphanumerics | A |
| OQ-16 ✅ | Guest object shape in request bodies | **Agreed 18 Dec:** CSV column names as keys, string values | A, B, C |

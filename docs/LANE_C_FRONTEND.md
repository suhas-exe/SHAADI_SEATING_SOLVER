# Lane C: Frontend (Jenny)

**Owner:** Jenny (Gemini) · **Branch:** `lane-c-frontend`
**Your folder:** `frontend/` (everything inside it)
**Don't touch:** `backend/`, `infra/`, `amplify.yml`, root config, `docs/` (Prateek); `scripts/`, `data/` (Suhas)

This file is everything lane C needs in one place. If it disagrees with [`contract.md`](contract.md), the contract wins. If the contract disagrees with [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md), the abstract wins.

---

## 0. Start your Gemini session

No copy-pasting: everything is in the repo.
1. `git pull`, then `git checkout -b lane-c-frontend` (or `git checkout lane-c-frontend` if it exists).
2. Open the repo folder in your AI tool and tell it: **"Read `BUILD_ABSTRACT.md` and `docs/LANE_C_FRONTEND.md`. I am Jenny, I own lane C."**
3. The session can open any other file in `docs/` (for example `contract.md`) when it needs more detail.

Rules for the session:
- React + Vite + TypeScript, a CSS grid of table cards for the map (§8). Libraries: `papaparse`, `qrcode`, and `@fontsource/fraunces` + `@fontsource/inter` (self-hosted fonts, so offline mode makes no network calls). **No router library, no UI framework, no state library.**
- Windows PowerShell commands.
- Build against **mocks** (`VITE_USE_MOCKS=true`) until Fri 9 PM. Mocks must match the contract exactly.
- Commit at each checkpoint on `lane-c-frontend`; open a PR into `main` (Prateek merges).
- **No AI co-author line** and no "Generated with" line in commits or PRs.

---

## 1. What you deliver

| Deliverable | Done when |
|---|---|
| Planner, 6 tabs (§7) | **Guests & hall:** upload CSV (row errors shown) or "Load sample wedding"; pick 1 of 3 halls. **Rules**, **Solve**, **Hall map** (warm/cold colours, reasons, pin/move), **Late RSVP** (moved guests highlighted, conflict messages), **Find your seat** (QR code, print card). Export CSV |
| Seat page | `/seat/:weddingId`: name search → table, spot on the map and walking directions, phone-friendly |
| Mocks + offline mode | `VITE_USE_MOCKS=true` works with no backend; `?demo=offline` works on the live site |
| Demo video | Under 3 minutes (target 2:45), recorded Sunday |

---

## 2. Your timeline (IST)

| ID | When | Task | Needs | Done when |
|---|---|---|---|---|
| C-01 | Thu eve | Vite React TS app in `frontend/`, ESLint + Prettier, `npm run build` → `dist` | — | Prateek can deploy the "hello" page |
| C-02 | Thu eve | `src/api/types.ts` (§4), `src/mocks/*.json` (§5), `src/api/client.ts` (§6) | contract | Mock calls work |
| C-03 | Thu eve | Static SVG hall map from a template | Suhas's halls (or the abstract's example) | Tables drawn |
| C-04 | Fri AM | Home: upload + sample + hall picker | C-02 | FE-02, FE-03 |
| C-05 | Fri AM | Warmth colours + legend, score card, guest panel with reasons (mocks) | C-03 | FE-04…06 |
| C-06 | **Fri 2 PM** | Share the Amplify preview link in chat | Prateek's Amplify app | Link posted |
| C-07 | Fri PM | Late RSVP form, moved banner + highlight, conflict messages (mocks) | C-05 | FE-07, FE-08 |
| **C-08** | **Fri 9 PM** | Mocks off; full flow on the live URL | Prateek's A-10 | E2E-01…05 live |
| C-09 | Sat AM | `?demo=offline` with Prateek's offline bundle | A-12 | FE-13 |
| C-10 | Sat AM | Lock/move: **dropdown first**, drag only if time; instant warning | A-11 | FE-09 |
| C-11 | Sat AM | Seat page + QR; mobile layout | A-11 | FE-10, MOB-01 |
| C-12 | Sat AM | Refresh restores the plan (P0); export CSV (P1) | A-09 | FE-11, FE-12 |
| — | **Sat 12:00** | **Feature freeze** | | |
| C-13 | Sat PM | Polish, phone test, practice screen recordings | freeze | MOB-01 |
| C-14 | Sun | Record and edit the video | all | Under 3:00 |

---

## 3. Project setup

```powershell
# from the repo root, Node 20 (nvm use 20)
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install papaparse qrcode
npm install -D @types/papaparse @types/qrcode vitest prettier
```

`package.json` scripts:
```json
{
  "scripts": {
    "predev": "node copy-halls.mjs",
    "dev": "vite",
    "prebuild": "node copy-halls.mjs",
    "build": "tsc -b && vite build",
    "lint": "eslint .",
    "format": "prettier --write .",
    "test": "vitest run"
  }
}
```

`copy-halls.mjs` copies Suhas's hall files into the app (the copy is gitignored, so `data/halls/` stays the single source):
```js
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("src/halls", { recursive: true });
cpSync("../data/halls", "src/halls", { recursive: true });
```
Load them with `import.meta.glob("./halls/*.json", { eager: true })`. Until Suhas pushes the halls (Thursday night), make a temporary hall from the abstract's example.

`.env.local` (not committed):
```
VITE_API_URL=https://<api-id>.execute-api.ap-southeast-2.amazonaws.com
VITE_USE_MOCKS=true
```

Structure:
```
frontend/src/
  main.tsx, App.tsx            path switch, tabs (§7)
  index.css                    black-and-gold theme; fonts from @fontsource (no network)
  api/types.ts, api/client.ts
  mocks/*.json
  halls/                       copied, gitignored
  state/useWedding.ts          load wedding + plan once; solve, RSVP, pin, move, explain
  lib/warmth.ts                warmth (§8)
  lib/rules.ts                 instant hard-rule check (§9)
  lib/csv.ts                   PapaParse wrapper + export
  lib/hallGrid.ts              tables on the hall's row/column grid (§8)
  lib/planStats.ts             soft score per rule, hard-rule counts, seat stats
  lib/directions.ts            "Row B · Bride side" + walking steps
  lib/coupleTitle.ts, lib/guests.ts
  pages/GuestsHall.tsx, Rules.tsx, Solve.tsx, HallMapPage.tsx, LateRsvp.tsx,
        FindSeatTab.tsx, PrintCard.tsx, Seat.tsx
  components/TableGrid.tsx, SeatPanel.tsx, LateFamilyForm.tsx, MapLegend.tsx, QrImage.tsx,
             EditableTitle.tsx, GuestSearch.tsx, MoveToTable.tsx, ConflictList.tsx,
             ui/TopNav.tsx, ui/Cards.tsx
  theme/Ornaments.tsx          SVG mandala and corner ornaments
```

---

## 4. Contract types (`src/api/types.ts`)

These mirror [`contract.md`](contract.md). Items marked PROPOSED use the default until the team decides otherwise (Prateek will tell you).

```ts
/** Guest as sent in request bodies: CSV column names, string values (agreed, OQ-16). */
export interface GuestRow {
  guest_id: string; name: string; family_group: string; side: string;
  age_group: string; wheelchair: string; keep_apart_with: string; rsvp: string;
}
/** Normalised guest from GET /weddings/{id} (agreed, OQ-3). */
export interface Guest {
  guest_id: string; name: string; family_group: string;
  side: "bride" | "groom"; age_group: "child" | "adult" | "elderly";
  wheelchair: "yes" | "no"; keep_apart_with: string;   // ids joined by ";"
  rsvp: "yes" | "no" | "late";
}

export interface HallFeature { type: "door" | "heater" | "exit" | "stage"; x: number; y: number }
export interface HallTable { id: string; x: number; y: number; seats: number; accessible: boolean }
export interface Hall { id: string; name: string; width: number; height: number; features: HallFeature[]; tables: HallTable[] }

export interface Score { hardBreaks: number; soft: number; familiesTogether: number }
/** Agreed, OQ-1 */
export interface Conflict {
  rule: "capacity" | "keep_apart" | "wheelchair" | "child_adult" | "rsvp_move_cap" | "infeasible_input";
  guestIds: string[]; tableId: string | null; message: string; suggestedFix: string;
}
/** Frozen */
export interface Plan {
  weddingId: string; version: number;
  assignments: Record<string, string>;   // guest_id -> table_id
  locked: string[]; score: Score; moved: string[]; conflicts: Conflict[];
}

export interface CreateWeddingResponse { weddingId: string; warnings?: { row: number; message: string }[] }
export interface WeddingFull { weddingId: string; hallId: string; guests: Guest[] }     // agreed, OQ-3
export interface Explain { guestId: string; tableId: string; reasons: string[] }        // strings (OQ-2)
export type SeatResult = { name: string; tableId: string }[];
export interface ApiErrorBody { error: string; detail?: unknown }
/** What /solve and /rsvp return when they go through Step Functions. */
export interface SfnEnvelope {
  executionArn: string; status: "SUCCEEDED" | "FAILED" | "TIMED_OUT" | "ABORTED";
  output?: string; error?: string; cause?: string;
}
```

**Endpoints you call**

| Function | Call | Returns |
|---|---|---|
| `createWedding(hallId, guests)` / `createSample(hallId)` | `POST /weddings` `{hallId, guests}` / `{hallId, sample: true}` | `CreateWeddingResponse` |
| `getWedding(id)` | `GET /weddings/{id}` (agreed, OQ-3) | `WeddingFull` |
| `solve(id)` | `POST /solve` `{weddingId}` | `Plan` (after unwrap) |
| `rsvp(id, guests)` | `POST /rsvp` `{weddingId, guests}` | `Plan` with `moved` |
| `lock(id, guestId, tableId \| null)` | `POST /lock` | `Plan` (409 if a hard rule breaks) |
| `getPlan(id)` | `GET /plan/{id}` | `Plan` (404 "No plan yet. Click Solve.") |
| `explain(id, guestId)` | `GET /explain/{id}/{guestId}` | `Explain` |
| `seat(id, name)` | `GET /seat/{id}?name=` (≥ 2 chars) | `SeatResult` (≤ 10) |
| `parseRule(id, text)` (P2) | `POST /parse-rule` | `{rule}` |

---

## 5. Mocks (`src/mocks/`)

One file per response shape. Hand-write them from these examples on Thursday. After Suhas's solver works (Fri 2 PM), replace `plan.json` and `wedding_full.json` with real output from the sample.

| File | Shape | Notes |
|---|---|---|
| `wedding.json` | `CreateWeddingResponse` | `{"weddingId": "w_ab12cd"}` |
| `wedding_full.json` | `WeddingFull` | At least 20 guests across several families; include Kamla Devi Sharma ("Nani"), Raju Verma and Mohan Verma |
| `plan.json` | `Plan` | `moved: []`, `conflicts: []`, `hardBreaks: 0` |
| `plan_rsvp.json` | `Plan` | Same plan + 6 Sharma guests, `moved: ["G044", "G210"]`, version + 1 |
| `plan_conflicts.json` | `Plan` | `hardBreaks: 1`, one conflict (example below) |
| `explain.json` | `Explain` | Example below |
| `seat.json` | `SeatResult` | `[{"name": "Kamla Devi Sharma", "tableId": "T4"}]` |
| `offline_plan.json` | offline bundle (§10) | From Prateek on Saturday (A-12) |

```json
{"guestId": "G001", "tableId": "T4",
 "reasons": ["Table T4 (10 seats, 9 taken)", "Warm zone (warmth 0.82)", "Sitting with 5 of 6 Sharma family members", "On the bride's side of the hall"]}
```
```json
{"rule": "keep_apart", "guestIds": ["G002", "G117"], "tableId": "T9",
 "message": "Raju Verma and Mohan Verma must be kept apart but both sit at T9.",
 "suggestedFix": "Move Mohan Verma to T11 (free seat, no clash)."}
```

---

## 6. API client (`src/api/client.ts`)

Three things matter:
1. **Mocks switch:** `VITE_USE_MOCKS === "true"` or `?demo=offline` in the page URL → return mock files after a 300 ms delay, with no network calls.
2. **Step Functions unwrap:** `/solve` and `/rsvp` may return `{executionArn, status, output: "<JSON string>"}`. Unwrap it. If Prateek switches to the direct-Lambda fallback, the same routes return the plan directly; your code must handle both shapes.
3. **Errors in plain words:** never show raw errors or stack traces.

```ts
const BASE = import.meta.env.VITE_API_URL as string;

export class ApiError extends Error {
  constructor(message: string, public detail?: unknown, public status?: number) { super(message); }
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the server. Try again, or open ?demo=offline.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, data.detail, res.status);
  if (data && typeof data === "object" && "executionArn" in data && "status" in data) {
    if (data.status === "SUCCEEDED") return JSON.parse(data.output) as T;
    let msg = data.error ?? "Solving failed.";
    try { msg = JSON.parse(data.cause).errorMessage ?? msg; } catch { if (data.cause) msg = data.cause; }
    throw new ApiError(msg);
  }
  return data as T;
}
```
URL-encode path parts: `` `/explain/${encodeURIComponent(id)}/${encodeURIComponent(guestId)}` ``.

---

## 7. Routes and screens

No router library: read `window.location.pathname` in `App.tsx`, and navigate with `history.pushState` + a state update (also listen to `popstate`). Every navigation keeps `?demo=offline`.

| Path | Page |
|---|---|
| `/` | **Guests & hall** (step 1; the other tabs are disabled until a wedding exists) |
| `/w/:weddingId/:tab` | One of 6 tabs: `guests`, `rules`, `solve`, `map`, `rsvp`, `seat` |
| `/w/:weddingId` | Opens `map` if the wedding has a plan, else `solve` |
| `/w/:weddingId/qr` | Printable QR card |
| `/seat/:weddingId?hall=<hallId>&title=<title>` | **Seat** (public guest page). The hall id travels in the URL, so the page needs no guest data. `title` is optional |

Prateek adds the Amplify rewrite rule so these deep links don't 404.

**Shared state.** `state/useWedding.ts` runs `getWedding(id)` + `getPlan(id)` once per wedding id (404 "No plan yet" → no plan). This is what makes the plan survive a refresh. Every tab reads the same state and calls the same actions: solve, RSVP, pin/unpin, move, and explain (cached per plan version).

**Top bar.** Logo, the 6 tabs, the wedding id, and an "Offline demo" or "Mock API" pill when either is on. **Late RSVP** and **Find your seat** are disabled until there is a plan.

**Couple's title.** Shown on the map, the QR card and the seat page. Default "Ananya & Rohan · Winter reception". It is editable (Edit button), stored in localStorage per wedding, and passed to the seat link as `?title=`.

### 7.1 Guests & hall (`/` or `/w/:id/guests`)
- **Upload CSV:** drop zone or "Choose file". PapaParse (`header: true`, `skipEmptyLines: true`). Strip a BOM from the first header (`\ufeffguest_id` → `guest_id`). Check the required columns `guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp` and list any missing ones. Send rows as `GuestRow[]`.
- **After a file is read:** a summary bar ("N guests loaded · K rows need fixing"), one card per bad row, and a preview of the first 8 rows. On a 400 response, show `detail` as **Row**, **Field**, **Problem**.
- **Load sample wedding:** `POST /weddings {hallId, sample: true}`. This is also the fallback if upload breaks before recording.
- **Hall cards:** 3 halls (`lawn_tent` "Lawn with tent", `banquet_hall`, `rooftop_terrace`), each with a small grid preview and its table and seat counts. Pick the hall **before** loading guests.
- **On success** go to **Rules**.
- **Changing the hall** of an existing wedding asks first, then creates a new wedding with the same guests (`POST /weddings`) and goes to **Solve**. A wedding is tied to one hall.

### 7.2 Rules (`/w/:id/rules`)
- **Plain-words rule** (FE-15, P2): `parseRule(id, text)` → a "Check this" card, for example "Keep apart · Raju Verma (G002) and Mohan Verma (G117) · hard rule", with **Add rule** and **Edit**. Nothing is saved before **Add rule**.
- **Saving a keep-apart pair:** the API has no "save rule" call. **Add rule** creates the wedding again with the pair added to both guests' `keep_apart_with`, then shows a banner on the new wedding's Rules tab. "Keep together" can't be saved yet; the card says to give the guests the same `family_group` in the CSV instead.
- **A pair that is already a rule** changes nothing: **Add rule** (and the "add a pair" form) shows "X and Y are already kept apart. Nothing to add." and does not create the wedding again, so the current wedding and its plan stay.
- **Errors:**
  - A 400 shows the server's message plus 'Try "Keep <name> away from <name>" with names from the guest list.'
  - A 404 or 405 means the route isn't deployed: "The plain-words rule reader isn't switched on for this server yet".
- **Also on this tab:**
  - The 4 hard rules.
  - The soft rules with their **fixed** penalties: 10 per extra table for a split family; `20 × (1 − warmth)` for elderly guests; 2 for the wrong side; 15 per late-RSVP move; at most 5 moves. These are labels, not sliders; the solver's weights are frozen.
  - The list of keep-apart pairs in the guest data, with an "add a pair" form.

### 7.3 Solve (`/w/:id/solve`)
- **Run solver** (or **Run solver again**) → `solve`. The "Solver run" card lists the 4 workflow steps (Validate guest list, Solve, Check rules, Save plan) and, afterwards, "Finished in X s · plan version N saved". X is measured in the browser; the API doesn't return per-step times.
- **Stat cards:** hard rules broken (green at 0), soft score, families together, guests seated.
- **Hard-rule checklist:** counts worked out locally from the plan: capacity, keep-apart pairs, wheelchair users at accessible tables, children with an adult of their family.
- **Soft-score breakdown:** one bar per soft rule (`lib/planStats.ts`). The bars add up to `plan.score.soft`; this is unit-tested against the offline plan.
- **Conflicts:** if `conflicts` is non-empty, list each `message` + **Suggested fix:** `suggestedFix`.
- **Saved plan card:** version and time, **Download plan as CSV** (client-side: `guest_id,name,family_group,table_id,locked`, prefixed with `"\ufeff"` so Excel shows names correctly), and **Open the hall map**.

### 7.4 Hall map (`/w/:id/map`)
- **Header:** the couple's title (editable), hall name, table and seat counts, and a red **Add late RSVP** button.
- **Stat cards:** guests seated, hard rules broken, average table fill, families together.
- **Map:** §8. **Airflow** toggles the warm/cold tint.
- **Selecting a guest or table:**
  - Search a name (from `WeddingFull`), or click a table and then a guest in its list.
  - The **Selected seat** panel shows name, table, row, side and age chips, and "Why this seat" (reasons from `explain`). It also has **Pin here** / **Unpin** and **Move to table**.
  - A selected table shows its full guest list.
- **Lock / move:**
  - Use the "Move to table" dropdown, or drag a guest chip onto a table.
  - Run `checkMove` (§9) **before** calling the API. Show the warning at once, and don't call `/lock` if the move breaks a hard rule.
  - A 409 from the server shows its message. Pinned guests show 📌.
- **Legend:** all seat states, warm and cold, heater, accessible table.

### 7.5 Late RSVP (`/w/:id/rsvp`)
- **Form:** family surname, side (radio), then member rows (name, age group, wheelchair).
  - The demo Sharma family of 6 (`data/late_family_sharma.json`) is filled in by default.
  - `guest_id`s are generated after the highest existing id (`G401`…), and `family_group` is `SURNAME_<n>`.
  - There's an optional keep-apart field.
  - A **Paste CSV rows** box accepts the same 8 columns.
  - **Find seats for N guests** → `rsvp`.
- **Result:**
  - A green banner: "Sharma family (6) added. N guests moved. All rules still met." It appears when `hardBreaks === 0`. An `rsvp_move_cap` conflict shows a red banner with its suggested fix ("Add 1 table of 10").
  - **Tables that changed:** a card per table, showing new, moved and staying guests.
  - **Who moved, and why:** each moved guest with `T13 → T14` and the reason from `explain`.
  - A score line: "Score A → B · move cost 15 (N × 15) · K of 5 moves left unused".
  - **See it on the hall map:** the changed tables pulse 3 times and keep an outline. The new guests' seats are marked "late RSVP" for this session only.

### 7.6 Find your seat (`/w/:id/seat` and `/w/:id/qr`)
- **QR card:** `QRCode.toDataURL` of `${window.location.origin}/seat/${weddingId}?hall=${hallId}&title=…` (dark on cream, so it scans well), the link with **Copy link**, and the editable title. Never hard-code localhost.
- **Print card:** opens `/w/:id/qr`, a print-ready card with the couple's title, "Find your seat", the QR code, the link and the hall name.

### 7.7 Seat page (`/seat/:weddingId?hall=…&title=…`)
- **Search:**
  - A welcome line with the couple's title and the hall name.
  - A big name input. At least 2 characters → `seat(id, name)` (debounced) → a list of `{name, tableId}` (at most 10).
- **Tap a result:**
  - The table number large (for example "T13").
  - "Row B · Bride side · next to the heater" (`lib/directions.ts`).
  - A mini hall map with the table glowing, 3 numbered walking steps from the door, and **Search another name**.
- **Privacy and layout:** one column, large tap targets, designed for phones first. Footer: "Only names and table numbers are shown". No other guest data anywhere on this page.

**Layout.** The two-column tabs stack into one column below 900 px. The map shrinks its gaps below 768 px.

---

## 8. Hall map (`components/TableGrid.tsx`, `lib/hallGrid.ts`, `lib/warmth.ts`)

- **Grid:**
  - The 3 halls are grids, so the map is a CSS grid of **table cards**, not an SVG drawing. `hallGrid(hall)` sorts tables into rows by `y` and columns by `x`: lawn tent 6 × 8, banquet hall 5 × 10, rooftop 6 × 8.
  - The centre aisle splits the bride half (`x < width / 2`) from the groom half.
  - Row letters run from the stage (A, at the top) to the entrance (at the bottom, "cold draught").
  - Bride and groom side labels sit above the columns.
- **Table cards:**
  - Label `T4`, `8/10`, a wheelchair icon if `accessible`, and the background tint from warmth (cream = warm, pale blue = cold) while **Airflow** is on.
  - Heater icons sit on the rows with heaters.
  - Each card's screen-reader label gives the seats taken and the warmth number, so colour isn't the only cue.
- **Seat squares:**
  - One per seat: seated, empty, selected guest, moved (by the last RSVP), and late RSVP.
  - No 400 name labels on the map; names are in the side panel. This keeps the map fast.
- **Sizes:** `full` on the Hall map tab, `mini` on the seat page, `tiny` on the hall cards.
- **Highlights:** the selected table, a searched guest's table, and tables changed by an RSVP (CSS pulse plus outline). Dropping a dragged guest chip on a card starts a move (§7.4).

Warmth must match Suhas's Python to 2 decimals (FE-04):
```ts
import type { Hall } from "../api/types";

export function computeWarmth(hall: Hall): Record<string, number> {
  const D = Math.hypot(hall.width, hall.height);
  const nearest = (x: number, y: number, type: string) => {
    const fs = hall.features.filter((f) => f.type === type);
    return fs.length ? Math.min(...fs.map((f) => Math.hypot(f.x - x, f.y - y))) : null;
  };
  const raw = hall.tables.map((t) => {
    const dh = nearest(t.x, t.y, "heater");
    const dd = nearest(t.x, t.y, "door");
    return (dh === null ? 0 : 1 - dh / D) - (dd === null ? 0 : 1 - dd / D);
  });
  const min = Math.min(...raw), max = Math.max(...raw);
  return Object.fromEntries(hall.tables.map((t, i) => [t.id, max === min ? 0.5 : (raw[i] - min) / (max - min)]));
}

/** 0 = cold blue, 1 = warm amber */
export const warmthColor = (w: number) => `hsl(${Math.round(210 - 175 * w)}, 75%, 55%)`;
```

---

## 9. Instant rule check (`lib/rules.ts`)

Before moving guest *g* to table *t*, check the 4 hard rules locally (FE-09):

| Rule | Warn when | Message |
|---|---|---|
| Capacity | guests at *t* (not counting *g*) ≥ seats | "T4 is full (10/10)." |
| Wheelchair | *g* uses a wheelchair and *t* isn't accessible | "T4 isn't wheelchair accessible." |
| Keep apart | any id in *g*'s `keep_apart_with` (or anyone listing *g*) sits at *t* | "Raju Verma must be kept apart from Mohan Verma (at T4)." |
| Child with family adult | *g* is a child and no adult/elderly of *g*'s family is at *t*; **or** *g* is the last adult/elderly of their family at the old table and a child of that family stays there | "Aarav Sharma would be without an adult from the Sharma family." |

Return a list of messages; empty = OK. The server re-checks and returns 409 if anything slips through.

---

## 10. Offline demo mode (`?demo=offline`)

The backup if the backend is down while recording. With `?demo=offline` in the URL, the client never calls the network. It answers from **`src/mocks/offline_plan.json`**, a bundle Prateek generates from a real run on Saturday (A-12):

```ts
interface OfflineBundle {
  wedding: WeddingFull;               // the sample wedding
  plan: Plan;                         // after Solve
  rsvpPlan: Plan;                     // after adding the late Sharma family
  explain: Record<string, string[]>;  // guestId -> reasons, for every guest
}
```
`solve` → `plan`; `rsvp` → `rsvpPlan`; `explain` → from the map; `seat` → search `wedding.guests` + the current plan; `lock` → update the plan locally.

Offline mode starts **unsolved**, as the server does for a new wedding: after **Load sample wedding** (or an upload) there is no plan until **Run solver**. Until then `getPlan` gives the 404 "No plan yet. Click Solve.", a late RSVP is refused, and `seat` finds nobody. `explain` uses the bundle's reasons only while the guest is still at the bundle's table and not pinned; after a pin or move it describes the guest's current table. **Run solver again** offline replays the bundled plan (there is no solver in the browser), so pins and an added late family are not kept after it; the demo never re-solves after a pin. `parseRule` reads the main sentence forms locally (`parseRuleLocally`) with exact guest names or ids.

---

## 11. Tests you own

Vitest for `lib/warmth.ts`, `lib/rules.ts`, `lib/csv.ts`, `api/client.ts`; the rest is a manual checklist (first on mocks, then live).

| ID | Check | Expected |
|---|---|---|
| FE-01 | `VITE_USE_MOCKS` true / false | True: no network calls. False: calls go to `VITE_API_URL`, never `undefined/solve` |
| FE-02 | Good CSV, BOM CSV, CSV with 3 bad rows | Rules tab / works / one card per bad row |
| FE-03 | Load sample wedding | 400 guests |
| FE-04 | Halls and map | 3 halls; colours + legend; `8/10`; accessible markers; warmth equals Suhas's values to 2 decimals |
| FE-05 | Score card | All 4 numbers; green at 0 |
| FE-06 | Click a guest | Reasons listed |
| FE-07 | Late RSVP | Banner with the moved count; tables pulse + outline |
| FE-08 | `plan_conflicts.json` | Message + suggested fix shown |
| FE-09 | Move onto a full table / next to a keep-apart partner | Warning **before** any API call; valid move → `/lock` → pin |
| FE-10 | Seat page + QR | QR = deployed origin + `/seat/{id}?hall=…`; search → highlight |
| FE-11 | Refresh `/w/{id}` | Same plan and names |
| FE-12 | Export | Opens in Excel with correct names |
| FE-13 | `?demo=offline` | Full flow with an empty network tab |
| FE-14 | Open `/seat/w_…` directly on Amplify | App loads (no 404/XML) |
| FE-15 | Parse rule (P2) | Rule card with Confirm / Cancel; nothing saved before Confirm |
| FE-16 | Client | Unwraps `SUCCEEDED`; `FAILED` → the cause's plain message; a plain plan passes through |

**End-to-end (on the Amplify URL, 3 times from scratch on Saturday afternoon):**

| ID | Step | Pass when |
|---|---|---|
| E2E-01 | Load sample (and once: upload `data/sample_wedding.csv`) | 400 guests |
| E2E-02 | Pick Lawn with tent | Warm and cold zones obvious |
| E2E-03 | Solve | < 10 s (warm); "0 rules broken" |
| E2E-04 | Click Nani; click an uncle | Warm-zone reason; "N tables away from …" |
| E2E-05 | Add the late Sharma family | "X guests moved, all rules met", X ≤ 5; moved tables flash |
| E2E-06 | Lock a guest, solve again; move to a full table | Locked guest stays; warning at once |
| E2E-07 | Phone: scan QR, search a name | Table highlighted |
| E2E-08 | Refresh; export | Plan unchanged; CSV opens |
| MOB-01 | Real phone, planner < 768 px + seat page | Panel stacks; seat page easy one-handed |

---

## 12. Your fallbacks

| Problem | Fallback |
|---|---|
| API not ready | Stay on mocks (`VITE_USE_MOCKS=true`) |
| CORS error in the console | Tell Prateek the exact origin shown; he adds it to the API's `CorsConfiguration` |
| Calls go to `undefined/solve` | `VITE_API_URL` missing at build time: Prateek redeploys with `infra/deploy-frontend.ps1` (it passes the API URL) |
| `/seat/w_123` gives a 404 or XML | Prateek adds the Amplify rewrite rule |
| Site doesn't show your merged change | The Amplify app uses manual deploys (no Git): ask Prateek to run `infra/deploy-frontend.ps1` after your PR merges |
| Map laggy | Tables only, names on hover/panel |
| Drag and drop fiddly | "Move to table" dropdown only |
| QR points at localhost | Build it from `window.location.origin` on the deployed site |
| Mobile layout broken | Stack the panel below 768 px; test on a phone Saturday |
| Upload broken before recording | Use "Load sample wedding" |
| Backend down while recording | `?demo=offline` |

---

## 13. Handoffs

| You get | From | When |
|---|---|---|
| Decided open questions | Prateek | Thu night |
| `data/halls/*.json`, `data/sample_wedding.csv`, `data/late_family_sharma.json` | Suhas | Thu night |
| Amplify app (manual deploys: `infra/deploy-frontend.ps1`, https://main.d22u2xny2qmsek.amplifyapp.com) | Prateek | Fri |
| `ApiUrl` (mock handlers) | Prateek | Fri AM |
| Real plan JSON + warmth values for your mocks/tests | Suhas | Fri ~2 PM |
| All routes live + `VITE_API_URL` set in Amplify | Prateek | **Fri 9 PM** |
| Offline bundle `offline_plan.json` | Prateek | Sat AM |

| You give | To | When |
|---|---|---|
| A buildable `frontend/` (for the "hello" page) | Prateek | Thu |
| Amplify preview link | Team | Fri 2 PM |
| The exact CORS origin(s) you see | Prateek | Fri 9 PM |
| The video link | Prateek (README, submission) | Sun, before 18:00 |

---

## 14. Demo video (yours)

Full script: [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md). Shots, about 2:45 in total:
1. **0:00–0:20** The problem: 400 guests, a cold night, two uncles who must not meet.
2. **0:20–0:45** Load sample → Lawn with tent → warm and cold zones show.
3. **0:45–1:15** Solve → tables fill → "0 rules broken".
4. **1:15–1:40** Click Nani (warm-zone reasons); click an uncle ("N tables away").
5. **1:40–2:10** Add the late Sharma family of 6 → "X guests moved, all rules met" → moved guests flash.
6. **2:10–2:30** Phone: scan the QR code, find a seat.
7. **2:30–2:45** Architecture: Amplify, API Gateway, Step Functions, Lambda, DynamoDB, S3.

Read the real numbers off the run before recording; the seed is fixed, so they repeat. Warm the backend first, record in 1080p, keep `?demo=offline` open as a backup, and check the final file is **under 3:00**.

---

## 15. Definition of done and PR rules

1. Works end to end on the deployed URL, not just on mocks.
2. Types and mocks match the contract exactly.
3. `npm run lint` and `npm run test` are clean; `npm run build` works.
4. Small PR into `main` at each checkpoint, no AI co-author lines.
5. Only files inside `frontend/` change.

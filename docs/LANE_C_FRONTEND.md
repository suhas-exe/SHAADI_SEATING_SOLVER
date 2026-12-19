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
- React + Vite + TypeScript, plain SVG for the map. Libraries: `papaparse`, `qrcode`. **No router library, no UI framework, no state library.**
- Windows PowerShell commands.
- Build against **mocks** (`VITE_USE_MOCKS=true`) until Fri 9 PM. Mocks must match the contract exactly.
- Commit at each checkpoint on `lane-c-frontend`; open a PR into `main` (Prateek merges).
- **No AI co-author line** and no "Generated with" line in commits or PRs.

---

## 1. What you deliver

| Deliverable | Done when |
|---|---|
| Home screen | Upload CSV (row errors shown) or "Load sample wedding"; pick 1 of 3 halls |
| Planner screen | Hall map with warm/cold colours, score card, guest panel with reasons, late RSVP form, moved banner + highlight, conflict messages, lock/move, QR code, export CSV |
| Seat page | `/seat/:weddingId`: name search → table + spot on the map, phone-friendly |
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
  main.tsx, App.tsx            path switch (§7)
  api/types.ts, api/client.ts
  mocks/*.json
  halls/                       copied, gitignored
  lib/warmth.ts                warmth + colour (§8)
  lib/rules.ts                 instant hard-rule check (§9)
  lib/csv.ts                   PapaParse wrapper + export
  pages/Home.tsx, pages/Planner.tsx, pages/Seat.tsx
  components/HallMap.tsx, Legend.tsx, ScoreCard.tsx, GuestPanel.tsx, GuestSearch.tsx,
             RsvpForm.tsx, MovedBanner.tsx, ConflictList.tsx, MoveToTable.tsx, QrCard.tsx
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
| `getWedding(id)` | `GET /weddings/{id}` (PROPOSED) | `WeddingFull` |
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

> **Update (19 Dec, gold redesign, Suhas):** the 3 pages below became a 6-tab app in a black-and-gold theme. Routes: `/` (Guests & hall, step 1), `/w/:id/{guests|rules|solve|map|rsvp|seat}`, `/w/:id` (map if a plan exists, else Solve), `/w/:id/qr` (printable QR card), and `/seat/:id?hall=&title=` (guest page, unchanged apart from the optional title). All behaviour in §7.1–7.3 is kept. `src/state/useWedding.ts` holds the shared load and actions; the map is `components/TableGrid.tsx` (table cards on the hall's row/column grid). New:
> - The Rules tab parses plain-words rules (FE-15). A confirmed keep-apart pair re-creates the wedding with that pair, because the contract has no "save rule" call.
> - The Solve tab shows the soft score per rule, recomputed in the browser with the frozen penalties.
> - The seat page gives walking directions.
> - The couple's title is editable and stored in localStorage.

No router library: read `window.location.pathname` in `App.tsx`, and navigate with `history.pushState` + a state update (also listen to `popstate`).

| Path | Page |
|---|---|
| `/` | **Home** |
| `/w/:weddingId` | **Planner** (PROPOSED route name) |
| `/seat/:weddingId?hall=<hallId>` | **Seat** (the hall id travels in the URL, so the public page needs no guest data) |

Prateek adds the Amplify rewrite rule so these deep links don't 404.

### 7.1 Home
- **Upload CSV:** PapaParse (`header: true`, `skipEmptyLines: true`). Strip a BOM from the first header (`\ufeffguest_id` → `guest_id`). Check the required columns `guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp` and list any missing ones. Send rows as `GuestRow[]`.
- **Load sample wedding:** `POST /weddings {hallId, sample: true}`. This is also the fallback if upload breaks before recording.
- **Hall picker:** 3 halls (`lawn_tent` "Lawn with tent", `banquet_hall`, `rooftop_terrace`, PROPOSED ids), each with a mini map preview.
- On a 400 response, show `detail` as a table: **Row**, **Field**, **Problem**. On success, go to `/w/{weddingId}`.

### 7.2 Planner (`/w/:weddingId`)
On load: `getWedding(id)` + `getPlan(id)` (404 "No plan yet" → show the map and a **Solve** button). This is what makes the plan survive a refresh.

| Part | Behaviour |
|---|---|
| Hall map | §8 |
| Score card | Hard breaks (green if 0, red otherwise, "0 rules broken"), soft score, families together, seated / total |
| Solve button | Spinner with "Seating 400 guests…"; then fill the tables |
| Guest search + panel | Search names (from `WeddingFull`) → select → `explain` → reasons list; also "Pin here" and "Move to table" |
| Late RSVP form | Family surname, side, then member rows (name, age group, wheelchair). Generate `guest_id`s after the highest existing id (`G401`…) and `family_group` = `SURNAME_<n>`. A "Paste CSV rows" box accepts the same 8 columns (handy for the demo). Submit → `rsvp` |
| Moved banner | `"{n} guest(s) moved, all rules met"` when `hardBreaks === 0`; moved guests' tables pulse for 3 s and keep an outline; the moved names are listed in the banner |
| Conflicts | If `conflicts` is non-empty, list each `message` + **Suggested fix:** `suggestedFix` (also for `rsvp_move_cap`: "Add 1 table of 10") |
| Lock / move | Dropdown "Move to table" (fallback-first) and drag a guest chip onto a table (only if time). Run `checkMove` (§9) **before** calling the API; show the warning at once and don't call `/lock` if it breaks a hard rule. A 409 from the server shows its message. Locked guests show a pin |
| QR card | `QRCode.toDataURL(\`${window.location.origin}/seat/${weddingId}?hall=${hallId}\`)` + "Copy link". Never hard-code localhost |
| Export CSV | Client-side: `guest_id,name,family_group,table_id,locked`; prefix `"\ufeff"` so Excel shows names correctly |
| Layout | Map left, panel right; **below 768 px the panel stacks under the map** |

### 7.3 Seat page (`/seat/:weddingId?hall=…`)
- Big name input ("Type your name"), at least 2 characters → `seat(id, name)` → a list of `{name, tableId}` (at most 10).
- Tap a result → that table is highlighted on the hall map (from `?hall=`), and "Your table: T4" is shown large.
- One column, large tap targets; no other guest data anywhere on this page.

---

## 8. Hall map (`HallMap.tsx`, `lib/warmth.ts`)

- `<svg viewBox="0 0 {width} {height}">`, scaled to the container width.
- **Tables:** circles (radius bigger for 10 seats than 8), fill = warmth colour, label `T4` and `9/10`, ♿ marker if `accessible`, 📌 badge if any locked guest sits there.
- **Features:** icons/labels for door, heater, exit and stage.
- **Draw tables only:** no 400 name labels. Names go in a hover tooltip per table and in the side panel. This keeps the map fast.
- **Highlights:** selected table, a searched guest's table, moved tables (CSS pulse 3 s + outline).
- **Legend:** gradient from "Cold (near doors)" to "Warm (near heaters)"; the numeric warmth appears on hover (don't rely on colour alone).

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

---

## 11. Tests you own

Vitest for `lib/warmth.ts`, `lib/rules.ts`, `lib/csv.ts`, `api/client.ts`; the rest is a manual checklist (first on mocks, then live).

| ID | Check | Expected |
|---|---|---|
| FE-01 | `VITE_USE_MOCKS` true / false | True: no network calls. False: calls go to `VITE_API_URL`, never `undefined/solve` |
| FE-02 | Good CSV, BOM CSV, CSV with 3 bad rows | Planner / works / row-error table |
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

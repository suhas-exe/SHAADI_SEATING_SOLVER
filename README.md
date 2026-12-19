# Shaadi Seating Solver

Seat 400 guests at a winter wedding in seconds: grandparents at warm tables away from the draught, wheelchair users at accessible tables, children with their family, and feuding uncles apart. When a family RSVPs late, at most 5 existing guests move, and every seat comes with a plain-English reason.

Built on AWS for the WeMakeDevs AWS Winter hackathon.

**Live app:** https://main.d22u2xny2qmsek.amplifyapp.com · **Offline demo (no backend):** https://main.d22u2xny2qmsek.amplifyapp.com/?demo=offline · **Demo video:** [TBD video link]

## What it does

1. **Load the guests.** Upload a CSV (bad rows are reported by row number and field) or load a 400-guest sample wedding.
2. **See the hall.** Pick one of 3 hall templates. Every table is tinted from warm to cold by its distance from the heaters and doors, so "away from the draught" is something you can see.
3. **Solve.** One click seats everyone and checks every rule: table capacity, wheelchair users at accessible tables, every child with an adult from their family, and keep-apart pairs.
4. **Ask why.** Click any guest to read why they sit there, for example "Warm zone (warmth 0.84)" or "5 tables away from Mohan Verma (keep apart)".
5. **Late RSVP.** Add a family and the plan changes as little as possible: at most 5 existing guests move, the family sits together where it can, and the app shows who moved and why.
6. **Pin and move.** Pin a guest or move them by hand. The app warns before any change that would break a rule, and the solver never moves a pinned guest.
7. **Rules in plain words.** Type "Keep Raju Verma away from Mohan Verma", confirm, and it becomes a rule.
8. **Find your seat.** Guests scan a QR code, type their name and see their table number, a mini map and walking directions. They see names and tables only.

## Results

Measured on the 400-guest sample (394 attending) in the lawn-with-tent hall (42 tables, 408 seats):

| | Result |
|---|---|
| Solver time on a laptop | **0.11 s** (`python -m solver`) |
| Whole solve request on the live API | **1.1–1.2 s** warm, **about 5 s** on a cold start (API Gateway → Step Functions → 4 Lambdas → DynamoDB) |
| Hard rules broken | **0** |
| Families of 2 or more fully together | **31 of 60** |
| Late Sharma family of 6 (wheelchair grandmother, 3 adults, 2 children) | **4 guests moved**, 0 hard rules broken, family at 2 tables with nobody alone, soft score 602.4 → 696.9 |
| Tests | 158 backend (pytest), 44 frontend (Vitest), 11 live API checks (`infra/smoke.ps1`), 17 live browser checks (`scripts/ui_demo_run.cjs`) |

Because the random seed is fixed (42), the same input always gives the same plan.

## Architecture

![Architecture: Amplify, API Gateway, Step Functions, Lambda, DynamoDB, S3 and CloudWatch in ap-southeast-2](docs/img/architecture.png)

Everything runs in one AWS account in **ap-southeast-2 (Sydney)**:

| Service | Role |
|---|---|
| **AWS Amplify Hosting** | Serves the React + TypeScript app |
| **Amazon API Gateway (HTTP API)** | One HTTPS entry point with CORS and throttling (10 requests/s, burst 20) |
| **AWS Step Functions (Express, synchronous)** | Runs **Validate → Solve → CheckRules → SavePlan** for `/solve` and `/rsvp`, and returns the plan in the same request |
| **AWS Lambda (Python 3.12)** | Each workflow step, plus create wedding, plan, wedding, explain, seat, lock and parse rule |
| **Amazon DynamoDB** | Weddings and plans; every solve, RSVP or lock saves a new plan version |
| **Amazon S3** | Uploaded guest lists and a CSV archive of each plan |
| **Amazon CloudWatch Logs** | Logs for every Lambda and the state machine |

CheckRules re-scores every plan from scratch before it is saved, so a plan that breaks a hard rule is never saved without its conflicts and suggested fixes. More detail, including request flows and the data model, is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## How the solver works

The solver in [`backend/solver/`](backend/solver/) is pure Python with no dependencies, so it runs the same on a laptop and in Lambda.

- **Scoring.** 4 hard rules cost 1000 per breach. 3 soft rules (family together, elderly guests in warm seats, bride's and groom's sides) and a cost per moved guest decide between valid plans.
- **Greedy start.** Pinned guests first, then wheelchair users, keep-apart pairs, elderly guests to the warmest tables, families from largest to smallest, then everyone else.
- **Simulated annealing.** Up to 20,000 steps or 8 seconds of moves and swaps, re-scoring only the two tables each step touches.
- **Late RSVP.** Starts from the saved plan. It tries to seat the whole family at one table, moving at most 5 existing guests. Only if that fails does it split the family, as little as possible. If nothing works within 5 moves, it keeps the old plan and suggests "Add 1 table of 10".
- **Explanations.** Each guest's reasons are worded from the same rules the solver scores: table, warmth, family, keep-apart distance, side, and any move.

## Try it

1. Open the [live app](https://main.d22u2xny2qmsek.amplifyapp.com). On **Guests & hall**, pick **Lawn with tent**, then **Load sample wedding**.
2. Open **Solve**, then **Run solver**. Then **Open the hall map** and search "Kamla" or "Raju" to see why they sit where they do.
3. Open **Late RSVP**. The Sharma family of 6 is already filled in: click **Find seats for 6 guests**.
4. Open **Find your seat** and scan the QR code with your phone.

If the backend is ever down, add `?demo=offline` to the URL: the app then runs entirely from a bundled copy of a real run.

## Run it locally

Needs Python 3.12 and Node.js 22 or later. Commands are for PowerShell on Windows.

```powershell
# Backend: solver and handlers
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install black ruff pytest boto3 moto
pytest                                    # 158 tests

# Seat the sample wedding from the command line
cd backend
python -m solver ..\data\sample_wedding.csv ..\data\halls\lawn_tent.json
cd ..

# Frontend
cd frontend
npm ci
npm test                                  # 44 tests
$env:VITE_USE_MOCKS = "true"; npm run dev # http://localhost:5173, no backend needed
```

To check a deployed site end to end in headless Chrome (17 checks, the whole demo flow), run `cd scripts; npm i --no-save puppeteer-core; cd ..` once, then `node scripts/ui_demo_run.cjs https://main.d22u2xny2qmsek.amplifyapp.com`.

To run the frontend against a deployed API instead, put `VITE_API_URL=<ApiUrl>` and `VITE_USE_MOCKS=false` in `frontend/.env.local`.

To deploy your own copy, see [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md): the backend uses `sam deploy` with [`samconfig.toml`](samconfig.toml), and the frontend uses [`infra/deploy-frontend.ps1`](infra/deploy-frontend.ps1).

## Repository layout

| Path | What's there |
|---|---|
| [`backend/solver/`](backend/solver/) | The seating solver: import, warmth, scoring, greedy start, annealing, late RSVP, explanations, rule parser |
| [`backend/handlers/`](backend/handlers/) | One Lambda handler per route and workflow step |
| [`frontend/`](frontend/) | React + TypeScript app (Vite), with mocks and the offline demo bundle |
| [`infra/`](infra/) | SAM template, state machine, build, deploy and smoke-test scripts |
| [`data/`](data/) | The 400-guest sample wedding, 3 hall templates and the late Sharma family |
| [`docs/`](docs/README.md) | PRD, SRS, TRD, architecture, API contract, test plan, runbook, decisions, demo script and write-up |

## Team

- **Prateek:** backend, AWS infrastructure and deployment
- **Suhas:** seating solver, then the frontend
- **Jenny:** frontend

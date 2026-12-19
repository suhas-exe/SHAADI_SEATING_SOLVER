# Shaadi Seating Solver

*Draft write-up for the WeMakeDevs AWS Winter hackathon. Owner: Suhas (lane B); finalise on Sunday. Replace every `[TBD]` with a measured value; don't submit targets as results.*

**Live app:** [TBD Amplify URL] · **Demo video:** [TBD link] · **Repo:** https://github.com/suhas-exe/SHAADI_SEATING_SOLVER
**Team:** Prateek, Suhas, Jenny

---

## The problem

Seating 400 guests at a winter wedding sounds like admin. In practice it's a puzzle with feelings attached. Grandparents need the warm tables away from the draughty doors. Wheelchair users need accessible tables near an exit. Children must sit with an adult from their family. Families want to sit together. And two uncles who haven't spoken in years must be at separate tables.

Everyone wants the same warm tables. Then, the night before, a family RSVPs late and the whole spreadsheet has to be redone.

## What we built

Shaadi Seating Solver turns a guest list and a hall layout into a seating plan that meets every hard rule, in seconds, and keeps it stable when things change.

1. **Load the guests:** upload a CSV (bad rows are reported with row numbers) or load a 400-guest sample wedding.
2. **See the hall:** pick one of 3 hall templates. Every table is coloured from warm to cold by its distance from heaters and doors, so "away from the draught" is visible.
3. **Solve:** one click seats everyone. A score card shows rules broken (0 on the sample), the soft score, and how many families sit together.
4. **Ask why:** click any guest to read why they sit there, in plain words: "Warm zone (warmth 0.82)", "Sitting with 5 of 6 Sharma family members", "4 tables away from Mohan Verma".
5. **Late RSVP:** add a family and the plan changes as little as possible: **at most 5 existing guests move**, and the app shows exactly who moved.
6. **Lock and move:** pin a guest or move them by hand; the app warns at once if that breaks a rule, and the solver never moves a pinned guest.
7. **Find your seat:** guests scan a QR code, type their name and see their table on the map.

## What makes it different

- **Minimal change, not a reshuffle.** Most seating tools re-solve from scratch, which moves guests who were already told their table. Ours fills empty seats first, and only then moves at most 5 people, chosen to cost the least.
- **Every seat is explained.** If the rules can't all be met, the app doesn't return a quietly bad plan: it names the clashing rules and suggests a fix ("Add 1 table of 10", "Mark T12 as accessible").
- **Winter, made visible.** Warmth isn't a hidden weight; it's the colour of every table on the map.

## How it's built on AWS

| Service | Role |
|---|---|
| **AWS Amplify Hosting** | Serves the React + TypeScript app, uploaded as a build by a deploy script (`infra/deploy-frontend.ps1`) |
| **Amazon API Gateway (HTTP API)** | One HTTPS front door with CORS; sends solves straight into Step Functions |
| **AWS Step Functions (Express, synchronous)** | Runs the seating workflow: **Validate → Solve → CheckRules → SavePlan**, returning the plan in the same request |
| **AWS Lambda (Python 3.12)** | Each workflow step, plus fast reads: plan, explain, seat lookup, lock |
| **Amazon DynamoDB** | Weddings and versioned plans (every solve, RSVP and lock is a new version) |
| **Amazon S3** | Archived uploads and plan exports |
| **AWS SAM** | Everything above as infrastructure as code, in one region (ap-southeast-2) |

The CheckRules step re-scores every plan from scratch before it's saved, so a plan with a broken hard rule can never be saved without its conflicts and suggested fixes. [TBD: if the direct-Lambda fallback was used, describe the deployed path honestly.]

## The solver

A pure-Python solver (standard library only, so it runs the same on a laptop and in Lambda):

- **Rules:** 4 hard rules (table capacity, keep apart, wheelchair at accessible tables, child with a family adult), each costing 1000 per breach, and 3 soft rules (family together, elderly in warm seats, bride/groom sides) plus a late-RSVP move cost.
- **Greedy start** in priority order: pinned guests, wheelchair users, keep-apart pairs, elderly guests to the warmest tables, families from largest to smallest, then everyone else.
- **Simulated annealing** for at most 20,000 steps or 8 seconds, moving or swapping guests and rescoring only the two tables each step touches.
- **Fixed random seed**, so the same input always gives the same plan.
- **Results on the 400-guest sample** (394 attending, on the lawn-with-tent hall): **under 1 second** on a laptop for all 20,000 steps, **0 hard breaks**, **31 of the 60 families with 2 or more guests** fully together. Late Sharma family of 6 (a wheelchair grandmother, 3 adults, 2 children): **4 guests moved**, still 0 hard breaks, re-planned in under 0.2 seconds. The family sits at 2 tables: the grandmother, one parent and both children at an accessible table, the other 2 adults together nearby, because every accessible table was full and seating all 6 there would have taken 6 moves. On the rooftop hall the whole family sits at one table after 2 moves.
- **All 3 halls:** under 1 second on a laptop and 0 hard breaks on each; 41 of the 60 families with 2 or more guests sit together in the banquet hall and on the rooftop terrace, which have 452 seats to the tent's 408. Cutting to 10,000 steps still gives 0 hard breaks on every hall.

## Challenges

- [TBD, e.g. getting the synchronous Step Functions integration and CORS right on HTTP API]
- [TBD, e.g. making incremental scoring match full scoring exactly]
- [TBD, e.g. keeping the late-RSVP change under 5 moves on a nearly full hall]
- Working as 3 people in parallel for 2.5 days: we froze the data and API contract on day 1 and built against mocks until the integration checkpoints.

## What's next

- Organiser accounts (Amazon Cognito) instead of link-based access
- Draw your own hall; more events (mehndi, sangeet)
- Rules in plain language via Amazon Bedrock [TBD: "shipped" or "next", depending on P2]
- Printable place cards and table signs from the export

## Try it

1. Open [TBD Amplify URL] → **Load sample wedding** → **Lawn with tent** → **Solve**.
2. Click a guest to see why they sit there.
3. Add a late family and watch at most 5 guests move.
4. Scan the QR code with your phone and find a seat.

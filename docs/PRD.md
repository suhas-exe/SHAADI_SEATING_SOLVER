# Product Requirements Document (PRD)

**Product:** Shaadi Seating Solver
**Event:** WeMakeDevs AWS Winter hackathon
**Team:** Prateek (lane A, lead), Suhas (lane B), Jenny (lane C)
**Status:** Approved for build · **Source of truth:** [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md) · **Contract:** [`contract.md`](contract.md)
**Last updated:** 17 Dec 2026

---

## 1. Problem

> Seat 400 guests at a winter wedding. Grandparents should sit away from the draught, wheelchair users need space, and two uncles must be at separate tables. The hard part is finding a workable plan when everyone wants the same warm tables, then adjusting it when a family RSVPs at the last minute.
> (Problem statement from the organisers)

Today, seating for a large Indian wedding is done in a spreadsheet or on paper by a stressed family member. Three things make it hard:

1. **Competing constraints.** Warm tables are scarce. Families want to sit together. Some relatives must not meet. Wheelchair users need accessible tables. Children need an adult from their family.
2. **Late changes.** A family that RSVPs the night before forces a re-plan. Re-shuffling everyone undoes days of negotiation and confuses guests who were already told their table.
3. **No explanation.** When a relative asks "why am I at table 14?", the planner has no quick answer. When the rules can't all be met, nobody knows which ones clash.

## 2. Goals and success metrics

| Goal | Metric | Target |
|---|---|---|
| Produce a valid plan fast | Time to seat the 400-guest sample | **Under 10 s**, **0 hard breaks** |
| Respect late RSVPs | Existing guests moved when a family is added | **At most 5**, with a list of who moved |
| Build trust in the plan | Guests whose seat can be explained | 100% (every guest has a reasons list) |
| Show the winter problem | Tables coloured warm → cold on the map | All tables in all 3 hall templates |
| Help guests on the day | Guest finds their table from a phone | Name search → table + map spot |
| Win on "Built on AWS" | AWS services used meaningfully | Amplify, API Gateway, Step Functions, Lambda, DynamoDB, S3 |

### Mapping to the judging criteria

| Judging criterion | How the product scores |
|---|---|
| Idea and impact | The 5 differentiators in section 3 directly address the organisers' pain points (warmth, accessibility, keep-apart, late RSVP) |
| Built on AWS (required to win) | Serverless stack: Amplify Hosting → API Gateway HTTP API → Step Functions Express → Lambda → DynamoDB + S3 |
| Design and usability | Visual hall map with warm/cold zones, click-to-explain, plain-language conflicts, mobile find-your-seat page |
| Execution (it must actually work) | P0 scope small enough to finish; fixed seed for repeatable results; offline demo fallback |
| Demo video | Scripted 2:45 flow ([`DEMO_SCRIPT.md`](DEMO_SCRIPT.md)) |

## 3. Differentiators

1. **Late RSVP with minimal change.** Adding a late family moves at most 5 existing guests and shows exactly who moved. Generic solutions re-shuffle everyone.
2. **Explain every seat.** Clicking a guest shows why they sit there. If the rules can't all be met, the app names the clashing rules and suggests a fix.
3. **Hall map with warm and cold zones.** Tables are coloured by their distance from heaters and doors, so "away from the draught" is visible.
4. **Lock and drag.** Pin a guest or move them by hand, and the solver respects it.
5. **Find your seat.** Guests scan a QR code, type their name and see their table.

## 4. Personas

| Persona | Who | Needs | Uses |
|---|---|---|---|
| **Planner** (primary) | The couple, a parent, or a hired wedding planner | A valid plan quickly; confidence that rules are met; handle late changes without chaos | Import, hall map, solve, explain, late RSVP, lock/move, export |
| **Family coordinator** | An aunt or uncle who "knows who can't sit with whom" | Make sure feuding relatives are apart and elders are comfortable | Explain panel, lock, (P2) rules in plain language |
| **Guest** | Any of the 400 guests, often elderly or not tech-savvy | Find their table on arrival without asking anyone | Find-your-seat page via QR code |
| **Wheelchair user** | Guest needing step-free access and space | Guaranteed seat at an accessible table near an exit | Indirect: hard rule in the solver |

## 5. Scope: features

P0 = must be in the video. P1 = cut first if late. P2 = only if there is spare time.

| # | Feature | Priority | Acceptance criteria ("done when") |
|---|---|---|---|
| 1 | Guest list import | P0 | CSV upload works; "Load sample wedding" loads 400 guests; bad rows give a clear error with the row number |
| 2 | Hall map | P0 | 3 templates; tables placed in SVG; warm-to-cold colour per table; seat counts like 8/10 |
| 3 | Rule engine | P0 | All 7 rules are checked; hard rules never broken in a returned plan |
| 4 | Solver | P0 | 400 guests seated in under 10 s, 0 hard breaks on the sample; a score card is shown |
| 5 | Late RSVP, minimal change | P0 | Add a family; at most 5 guests moved; banner "X guests moved, all rules met"; moved guests highlighted |
| 6 | Explain every seat | P0 | Click a guest to see a list of reasons; clashing rules shown in plain words with a suggested fix |
| 7 | Lock and drag | P1 | Pinned guests never move; dragging warns at once if a rule breaks |
| 8 | Find your seat page | P1 | `/seat/:weddingId` with a QR code; name search shows the table and its spot on the map |
| 9 | Rules in plain language | P2 | A sentence becomes a rule via Bedrock, and is shown for confirmation before it's saved |
| 10 | Save and export | P0 save, P1 export | The plan survives a page refresh; download as CSV |

The 7 seating rules (plus the late-RSVP move cost) are listed with their penalties in [`contract.md` §2.4](contract.md#24-rules).

## 6. User stories

| ID | As a… | I want to… | So that… | Feature |
|---|---|---|---|---|
| US-01 | Planner | upload my guest CSV | I don't retype 400 names | 1 |
| US-02 | Planner | load a sample wedding with one click | I can try the product (and the demo never depends on a file) | 1 |
| US-03 | Planner | see exactly which CSV row is wrong | I can fix it in Excel quickly | 1 |
| US-04 | Planner | choose one of 3 hall layouts | the plan matches the venue | 2 |
| US-05 | Planner | see which tables are warm and which are cold | I understand why elders are placed where they are | 2 |
| US-06 | Planner | get a full seating plan with one click | I don't spend days on a spreadsheet | 3, 4 |
| US-07 | Planner | see a score card (rules broken, families together) | I know at a glance if the plan is good | 4 |
| US-08 | Planner | add a late family and move as few people as possible | guests who already know their table aren't disturbed | 5 |
| US-09 | Planner | see who was moved | I can tell those few guests | 5 |
| US-10 | Family coordinator | click a guest and read why they sit there | I can answer "why am I at this table?" | 6 |
| US-11 | Planner | be told which rules clash and how to fix it | I'm never stuck with a silently bad plan | 6 |
| US-12 | Planner | pin a guest to a table | the solver never moves the bride's grandmother | 7 |
| US-13 | Planner | move a guest by hand and be warned if a rule breaks | I stay in control without breaking rules | 7 |
| US-14 | Guest | scan a QR code and type my name | I find my table without asking anyone | 8 |
| US-15 | Family coordinator | type "keep Raju away from Mohan" | I don't have to edit the CSV | 9 |
| US-16 | Planner | refresh the page and still see my plan | I don't lose work | 10 |
| US-17 | Planner | download the plan as CSV | I can print place cards | 10 |

## 7. Key user flows

```mermaid
flowchart LR
    A[Open app] --> B{Have a CSV?}
    B -- yes --> C[Upload CSV]
    B -- no --> D[Load sample wedding]
    C --> E[Pick hall template]
    D --> E
    E --> F[Hall map shows warm/cold tables]
    F --> G[Solve]
    G --> H[Score card + filled tables]
    H --> I[Click guest: reasons]
    H --> J[Late RSVP: add family]
    J --> K[Banner: X guests moved + highlight]
    H --> L[Lock / move a guest]
    H --> M[Share QR code]
    M --> N[Guest: /seat/:weddingId, search name]
    H --> O[Export CSV]
```

1. **Set up:** upload a CSV or load the sample → pick a hall → see the map coloured by warmth.
2. **Solve:** click Solve → tables fill → score card shows 0 hard breaks.
3. **Explain:** click a guest → side panel lists reasons ("Warm zone (warmth 0.82)", "Sitting with 5 of 6 Sharma family members").
4. **Late RSVP:** enter a new family → re-solve with minimal change → banner "3 guests moved, all rules met" → moved guests highlighted.
5. **Lock/move:** pin a guest or move them to another table → immediate warning if a rule breaks → solver respects it on the next solve.
6. **Find your seat:** guest scans the QR → types their name → sees the table and its spot on the map.

## 8. Assumptions

- About 2.5 days of build time for a team of 3, with one shared AWS account (Prateek's) in **ap-southeast-2 (Sydney)**.
- The hall comes from **3 JSON templates**; users don't draw halls.
- Tables of 8 and 10 seats.
- The test data is a **generated 400-guest sample list** with Indian names.
- A late RSVP may move **at most 5** existing guests.
- There are no user accounts. A wedding is identified by a random `weddingId` in the URL.

## 9. Out of scope

User accounts and login, drawing custom halls, more than 600 guests, invitations, payments, multiple events (mehndi, sangeet), and anything not in section 5.

## 10. Release plan and cut-lines

| Milestone | Date (IST) | Must include |
|---|---|---|
| Feature freeze | **Sat 19 Dec 2026, 12:00** | All P0; P1 if done |
| Submission | **Sun 20 Dec 2026, by 18:00** (hard close at midnight) | GitHub repo, write-up, demo video under 3 min |

**Cut order if late:** feature 9 (P2) → feature 10 export (P1) → feature 8 (P1) → feature 7 drag (keep the "Move to table" dropdown fallback). P0 features are never cut. If a P0 feature fails, use the fallbacks in [`RISK_REGISTER.md`](RISK_REGISTER.md).

## 11. Related documents

[`SRS.md`](SRS.md) (requirements with IDs) · [`TRD.md`](TRD.md) (how to build) · [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`contract.md`](contract.md) · [`TEST_PLAN.md`](TEST_PLAN.md) · [`PROJECT_PLAN.md`](PROJECT_PLAN.md)

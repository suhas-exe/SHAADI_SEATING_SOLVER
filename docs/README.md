# Documentation

Build documents for **Shaadi Seating Solver** (WeMakeDevs AWS Winter hackathon). They expand [`BUILD_ABSTRACT.md`](../BUILD_ABSTRACT.md) and never override it: if a document and the abstract disagree, the abstract wins. The data and API formats are frozen in [`contract.md`](contract.md).

## Start here: your lane file

Each person needs **one file**. It has everything for that lane: tasks and timeline, the contract parts they touch, specs, tests, fallbacks and handoffs. Pull the repo, open it in your AI tool, and point the session at `BUILD_ABSTRACT.md` and your lane file.

| Lane | Person | File |
|---|---|---|
| A: backend and AWS | Prateek | [LANE_A_BACKEND.md](LANE_A_BACKEND.md) |
| B: solver and data | Suhas | [LANE_B_SOLVER.md](LANE_B_SOLVER.md) |
| C: frontend | Jenny | [LANE_C_FRONTEND.md](LANE_C_FRONTEND.md) |

The documents below are the full reference set that the lane files are drawn from.

## Documents

| Document | What it answers | Main readers | Owner |
|---|---|---|---|
| [PRD.md](PRD.md) | What are we building, for whom, and how do we know it's good? | Everyone, judges | A |
| [SRS.md](SRS.md) | Exactly what must the system do? (numbered requirements + traceability) | Everyone, AI sessions | A |
| [TRD.md](TRD.md) | How does each lane build its part? (modules, formulas, storage, config) | Lanes A, B, C | A |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How do the AWS pieces fit together? (diagrams, flows, IAM, fallbacks) | Everyone, judges | A |
| [contract.md](contract.md) | What are the exact JSON/CSV shapes and endpoints? **Frozen.** Plus open questions | Everyone | A |
| [TEST_PLAN.md](TEST_PLAN.md) | How do we prove each feature works? (test IDs, smoke script, E2E checklist) | Everyone | A/B/C |
| [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md) | How do we set up AWS, deploy, debug and tear down on Windows? | Lane A (others: §1, 3, 9) | A |
| [PROJECT_PLAN.md](PROJECT_PLAN.md) | Who does what, when, and what's cut if we're late? | Everyone | A |
| [RISK_REGISTER.md](RISK_REGISTER.md) | What can break, and what's the fallback? | Everyone | A |
| [DECISIONS.md](DECISIONS.md) | Why did we choose this design? (ADRs) | Everyone, judges | A |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | What exactly is in the 2:45 video? | Lane C, Lane A | C |
| [WRITEUP.md](WRITEUP.md) | Hackathon write-up draft | Judges | B |

## Reading order

**Everyone, Thursday evening (30 min):** PRD → contract (especially [§9 open questions](contract.md#9-open-questions)) → PROJECT_PLAN.

| Lane | Then read |
|---|---|
| **A: Prateek** (backend and AWS) | ARCHITECTURE → TRD §5–7 → DEPLOYMENT_RUNBOOK → TEST_PLAN §5–7 → RISK_REGISTER |
| **B: Suhas** (solver and data) | SRS §3.3–3.6 → TRD §3 → TEST_PLAN §2–4 |
| **C: Jenny** (frontend) | SRS §3–4 → TRD §4 → contract §3.2 (Step Functions envelope) → TEST_PLAN §8–9 → DEMO_SCRIPT |

## For AI coding sessions

Open the repo in your AI tool and say: "Read `BUILD_ABSTRACT.md` and `docs/LANE_<X>_*.md`. I am <name>, I own lane <X>." Requirements are referenced by ID (e.g. `FR-RSVP-3`) and tests by ID (e.g. `ST-RSVP-02`), so ask the session to cite them in commit messages and PRs.

## Keeping the docs current

- Contract changes follow [`contract.md` §1](contract.md#1-change-control); Prateek edits shared docs.
- When an open question is decided, update `contract.md` §9 and remove the **PROPOSED** marker wherever it appears (`PROPOSED` is easy to search for).
- When a fallback is used (e.g. direct-Lambda solve), note it in [`DECISIONS.md`](DECISIONS.md) and make the write-up and video match what was actually deployed.

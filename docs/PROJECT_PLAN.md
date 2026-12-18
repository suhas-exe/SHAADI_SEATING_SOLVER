# Project Plan

**Team:** Prateek (lane A, lead), Suhas (lane B), Jenny (lane C) · **Last updated:** 17 Dec 2026
**Window:** Thu 17 Dec evening → **feature freeze Sat 19 Dec 12:00 IST** → **submit by Sun 20 Dec 18:00 IST** (hard close at midnight)

---

## 1. Lanes

| Lane | Owner | AI | Folders | Owns |
|---|---|---|---|---|
| A: backend and AWS | Prateek | Claude | `infra/`, `backend/handlers/`, `amplify.yml`, root config, `docs/` | SAM template, API Gateway, Step Functions, DynamoDB, S3, Amplify hosting, integration, merging PRs |
| B: solver and data | Suhas | Claude | `backend/solver/`, `scripts/`, `data/` | Sample data generator, hall templates, scoring, greedy + annealing, explain, late RSVP, conflicts, unit tests |
| C: frontend | Jenny | Gemini | `frontend/` | Upload and sample screen, hall map, score card, guest panel, late RSVP form, lock/move, find-your-seat page with QR, mocks |

Each person's AI session starts with `BUILD_ABSTRACT.md`, then their lane file ([`LANE_A_BACKEND.md`](LANE_A_BACKEND.md), [`LANE_B_SOLVER.md`](LANE_B_SOLVER.md) or [`LANE_C_FRONTEND.md`](LANE_C_FRONTEND.md)), then "I am <name>, I own lane <A/B/C>".

## 2. Work breakdown

IDs are referenced in PR titles, e.g. `B-04: incremental scoring`. "Needs" = dependencies.

### Lane A (Prateek)

| ID | Task | Needs | When | Priority |
|---|---|---|---|---|
| A-01 | Student verification (all 3), $5 budget alert, teammates invited in AWS Settings | — | Thu | P0 |
| A-02 | Repo: `.gitattributes`, `.gitignore`, `pyproject.toml` (Black/Ruff/pytest), root ESLint/Prettier note, `docs/` | — | Thu | P0 |
| A-03 | Agree open questions OQ-1…16 in chat; update `contract.md` | A-02 | Thu | P0 |
| A-04 | Amplify app on `main` with a "hello" page; note the URL | C-01 | Thu | P0 |
| A-05 | SAM skeleton: HTTP API + CORS, DynamoDB tables, S3 bucket, all handlers returning mock JSON; deployed | A-02 | Fri AM | P0 |
| A-06 | `common.py` (event parsing, envelope, CORS, DynamoDB helpers), `create_wedding` with the bundled sample | A-05, B-01 | Fri AM | P0 |
| A-07 | **Fri 2 PM:** solver wired into the `solve` Lambda; `POST /solve` returns a real plan | B-06 | Fri 2 PM | P0 |
| A-08 | Step Functions Express: Validate → Solve → CheckRules → SavePlan, sync integration on `/solve` and `/rsvp` (**1-hour time box**, then fallback 8.3) | A-07 | Fri PM | P0 |
| A-09 | `get_plan`, `get_wedding`, `explain`, versioned `save_plan` with conditional put | A-06 | Fri PM | P0 |
| A-10 | **Fri 9 PM:** `VITE_API_URL` in Amplify + redeploy; all routes live; API smoke tests pass | A-08, A-09 | Fri 9 PM | P0 |
| A-11 | `/lock`, `/seat` | A-10, B-10 | Sat AM | P1 |
| A-12 | Offline demo plan JSON handed to lane C | A-10 | Sat AM | P0 |
| A-13 | Bedrock `/parse-rule`, only if everything else works | A-11 | Sat AM | P2 |
| A-14 | README + architecture image (export from `ARCHITECTURE.md` Mermaid); run the demo flow 3 times | freeze | Sat PM | P0 |
| A-15 | Final merge, tag `v1.0`, submit form by 18:00 | all | Sun | P0 |

### Lane B (Suhas)

| ID | Task | Needs | When | Priority |
|---|---|---|---|---|
| B-01 | `generate_sample.py` → `data/sample_wedding.csv` (400 guests, ~60 families, 12 wheelchair, 6 keep-apart pairs, Nani, two uncles) | — | Thu | P0 |
| B-02 | 3 hall templates (~450 seats, accessible tables near the exit) + `late_family_sharma.json` | — | Thu | P0 |
| B-03 | `model.py` import + normalisation + `UT-IMP-*` | B-01 | Fri AM | P0 |
| B-04 | `hall.py` warmth + `score.py` full and incremental + `UT-RULE-*`, `UT-WARM-*`, `UT-SCORE-01` (tiny cases first) | B-02 | Fri AM | P0 |
| B-05 | `greedy.py` + `anneal.py` (seed 42, 20,000 steps / 8 s) | B-04 | Fri AM | P0 |
| B-06 | `api.py` + CLI; **checkpoint: CLI < 10 s, 0 hard breaks**; PR merged by Fri 2 PM | B-05 | Fri 2 PM | P0 |
| B-07 | `feasibility.py` + `conflicts.py` + suggested fixes | B-06 | Fri PM | P0 |
| B-08 | `explain.py` reasons | B-06 | Fri PM | P0 |
| B-09 | `rsvp.py` minimal change, max 5 moves | B-06 | Fri PM | P0 |
| B-10 | Lock support in greedy, anneal and RSVP; edge-case tests | B-09 | Sat AM | P1 |
| B-11 | Regex rule parser (fallback for P2) | B-10 | Sat AM | P2 |
| B-12 | Fix solver bugs found in integration | A-10 | Fri night–Sat | P0 |
| B-13 | Write-up draft ([`WRITEUP.md`](WRITEUP.md)), then finalise | freeze | Sat PM–Sun | P0 |

### Lane C (Jenny)

| ID | Task | Needs | When | Priority |
|---|---|---|---|---|
| C-01 | Vite React TS app, ESLint/Prettier, `amplify.yml`-compatible build | — | Thu | P0 |
| C-02 | `src/mocks/*.json` from `contract.md` §7; `api/client.ts` with the mocks switch and Step Functions unwrap | A-03 | Thu | P0 |
| C-03 | Static SVG hall map from a template (`copy-halls.mjs`) | B-02 | Thu | P0 |
| C-04 | Upload/sample screen + hall picker | C-02 | Fri AM | P0 |
| C-05 | Warmth colours + legend, score card, guest panel with reasons (on mocks) | C-03 | Fri AM | P0 |
| C-06 | Share the Amplify preview | A-04 | Fri 2 PM | P0 |
| C-07 | Late RSVP form, moved banner and highlight, conflict messages (on mocks) | C-05 | Fri PM | P0 |
| C-08 | **Fri 9 PM:** mocks off; full flow on the live URL | A-10 | Fri 9 PM | P0 |
| C-09 | `?demo=offline` with the bundled plan | A-12 | Sat AM | P0 |
| C-10 | Lock/move: dropdown first, drag if time; instant hard-rule warning | A-11 | Sat AM | P1 |
| C-11 | Find-your-seat page + QR; mobile layout | A-11 | Sat AM | P1 |
| C-12 | Export CSV; refresh restores the plan | A-09 | Sat AM | P0 save / P1 export |
| C-13 | Polish, phone test, screen-record practice runs | freeze | Sat PM | P0 |
| C-14 | Record and edit the video (under 3 min), following [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) | all | Sun | P0 |

## 3. Timeline (IST)

| When | Lane A (Prateek) | Lane B (Suhas) | Lane C (Jenny) |
|---|---|---|---|
| Thu evening | A-01…A-04 | B-01, B-02 | C-01…C-03 |
| Fri morning | A-05, A-06 | B-03…B-05 | C-04, C-05 |
| **Fri 2 PM checkpoint** | **A-07** | **B-06 merged** | C-06 |
| Fri afternoon | A-08, A-09 | B-07…B-09 | C-07 |
| **Fri 9 PM checkpoint** | **A-10** | B-12 | **C-08** |
| Sat to 12:00 | A-11, A-12, (A-13) | B-10, (B-11) | C-09…C-12 |
| **Sat 12:00** | **Feature freeze for everyone** | | |
| Sat afternoon | A-14 | B-13 | C-13 |
| Sun | A-15 (submit by 18:00) | B-13 final | C-14 |

```mermaid
gantt
    title Shaadi Seating Solver build (IST)
    dateFormat  YYYY-MM-DD HH:mm
    axisFormat  %a %H:%M
    section Lane A
    Setup, Amplify hello          :a1, 2026-12-17 18:00, 5h
    SAM skeleton + handlers       :a2, 2026-12-18 08:00, 6h
    Step Functions + routes       :a3, 2026-12-18 14:00, 7h
    Lock, seat, offline           :a4, 2026-12-19 08:00, 4h
    README, demo runs             :a5, 2026-12-19 13:00, 6h
    section Lane B
    Sample data + halls           :b1, 2026-12-17 18:00, 5h
    Score, greedy, anneal         :b2, 2026-12-18 08:00, 6h
    Explain, RSVP, conflicts      :b3, 2026-12-18 14:00, 7h
    Locks, edge cases             :b4, 2026-12-19 08:00, 4h
    Write-up                      :b5, 2026-12-19 13:00, 6h
    section Lane C
    App, mocks, static map        :c1, 2026-12-17 18:00, 5h
    Upload, map, score, panel     :c2, 2026-12-18 08:00, 6h
    RSVP UI, conflicts            :c3, 2026-12-18 14:00, 7h
    Lock, seat page, QR, offline  :c4, 2026-12-19 08:00, 4h
    Polish + video                :c5, 2026-12-19 13:00, 6h
    section Milestones
    Fri 2 PM checkpoint           :milestone, 2026-12-18 14:00, 0h
    Fri 9 PM checkpoint           :milestone, 2026-12-18 21:00, 0h
    Feature freeze                :milestone, 2026-12-19 12:00, 0h
    Submit                        :milestone, 2026-12-20 18:00, 0h
```

## 4. Checkpoint gates

| Gate | Pass criteria | If it fails |
|---|---|---|
| Thu evening | Live Amplify "hello" page; sample CSV + 3 halls committed; contract open questions decided | Carry over to Fri 08:00; nothing else starts on Fri until the contract is agreed |
| **Fri 2 PM** | `curl`/`Invoke-RestMethod POST /solve` returns a real plan with 0 hard breaks | Lane B pairs with lane A; Lane C continues on mocks |
| **Fri 9 PM** | Full P0 flow on the Amplify URL against the real API | Switch `/solve` to the direct-Lambda fallback; keep mocks for any route not ready; fix overnight only P0 |
| **Sat 12:00** | All P0 done; P1 that isn't done is cut | No new features after this; bug fixes only |
| Sun 18:00 | Repo tagged, write-up and video (< 3 min) submitted | Submit whatever works; never miss the form |

## 5. Ways of working

**Branches and PRs**
- Branches: `lane-a-backend`, `lane-b-solver`, `lane-c-frontend`. Commit at each checkpoint; open a PR into `main`; Prateek merges.
- Small PRs, merged at each checkpoint. Each lane changes only its own folders. Shared files (`README.md`, `docs/contract.md`, root config) are edited only by Prateek.
- **No `Co-Authored-By: Claude`** or any AI co-author or "Generated with" line in commit messages or PR descriptions.
- Run the lane's lint and tests before every PR (see [`TRD.md` §8](TRD.md#8-coding-standards)).

**Definition of done** (per task)
1. It works end to end for its feature, not just in isolation ("one feature that works beats five that almost do").
2. Matches [`contract.md`](contract.md) exactly.
3. Its tests in [`TEST_PLAN.md`](TEST_PLAN.md) pass.
4. Lint clean; merged into `main`.

**Mock-first parallel work**
- Lane C builds against `frontend/src/mocks/*.json` with `VITE_USE_MOCKS=true` until Fri 9 PM.
- Lane B builds a pure-Python solver with a CLI and unit tests; it never imports boto3. Lane A's handlers just call `solver.api`.
- Lane A deploys handlers that return the mocks first (Fri AM), then swaps in the solver.

**Communication**
- Team chat for contract changes, checkpoint status and blockers. Post "✅ <checkpoint>" or "❌ <checkpoint> + fallback chosen".
- If blocked for more than 30 minutes, say so in chat. If blocked for more than 1 hour on an item with a fallback in section 8 of the abstract, switch to the fallback.

## 6. Cut order if late

1. Feature 9: rules in plain language (P2).
2. Feature 10: CSV export (P1); keep save.
3. Feature 8: find-your-seat page (P1).
4. Feature 7: drag and drop → keep only the "Move to table" dropdown; then cut lock entirely if needed.
5. Step Functions → the direct-Lambda fallback (keep the state machine in the template and the architecture story).

P0 features (1–6, save) are never cut. If a teammate drops out, each lane's P0 work is small enough for another person to finish on Saturday morning.

## 7. Submission checklist (Sun)

- [ ] `main` tagged `v1.0`; README with architecture diagram and live URL
- [ ] Write-up final ([`WRITEUP.md`](WRITEUP.md))
- [ ] Demo video under 3 minutes (target 2:45), uploaded and link tested in a private window
- [ ] All 3 students verified on AWS Builder Center
- [ ] Form submitted **by 18:00 IST**
- [ ] Stack left running until judging ends; teardown afterwards ([`DEPLOYMENT_RUNBOOK.md` §10](DEPLOYMENT_RUNBOOK.md#10-teardown-after-judging))

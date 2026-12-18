# Solver handoff files (lane B → lane C)

Real outputs of `backend/solver` on the sample wedding, for frontend mocks and checks.
Regenerate them from the repo root with `py -3.12 scripts/generate_handoff.py`; they
come out identical every time (fixed seed).

| File | What it is | Matches |
|---|---|---|
| `warmth.json` | Warmth per table for all 3 halls (4 decimals) | `computeWarmth` in `frontend/src/lib/warmth.ts`: all 134 tables agree to 2 decimals (checked 18 Dec) |
| `plan_lawn_tent.json` | `POST /solve` on `lawn_tent` (version 1) | Plan JSON (contract §2) |
| `plan_rsvp_lawn_tent.json` | `POST /rsvp` with `late_family_sharma.json` (version 2): 1 guest moved, 0 hard breaks | Plan JSON with `moved` |
| `explain_examples.json` | `GET /explain` for Nani (G001), the uncles (G002, G117), the moved guest, Shanti (G401), a late child (G405) and a sample child | `{guestId, tableId, reasons}` |
| `plan_conflicts_lawn_tent.json` | The uncles put at one table by hand, then re-scored: `hardBreaks: 1` with a `keep_apart` conflict and a suggested fix | Plan JSON with `conflicts` |
| `precheck_too_many_guests.json` | Upfront check with 420 guests for 408 seats | Conflict list (`infeasible_input`) |

Notes:
- `weddingId` and `version` are added the way lane A's handlers add them; everything else is solver output.
- Explain returns `"tableId": null` (reason "Not seated (RSVP no)") for a guest who said no.
- Every `suggestedFix` is a full sentence ending in a full stop.

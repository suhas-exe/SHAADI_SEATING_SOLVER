"""Write real solver outputs to data/handoff/ for the frontend mocks and checks (lane C).

Usage (PowerShell, from the repo root):
    py -3.12 scripts/generate_handoff.py

Everything comes from backend/solver with the fixed seed, so re-running gives the same
files. `weddingId` and `version` are filled in the way lane A's handlers add them.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "backend"))

from solver import api  # noqa: E402

OUT = REPO / "data" / "handoff"
HALL_IDS = ("lawn_tent", "banquet_hall", "rooftop_terrace")
WEDDING_ID = "w_sample01"


def write(name: str, data) -> None:
    (OUT / name).write_bytes((json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode())
    print(f"wrote data/handoff/{name}", file=sys.stderr)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    guests, _, errors = api.load_guests_csv(REPO / "data" / "sample_wedding.csv")
    assert not errors

    # 1. Warmth per table, for checking the TypeScript port (must agree to 2 decimals).
    warmth = {}
    for hid in HALL_IDS:
        hall = api.load_hall(REPO / "data" / "halls" / f"{hid}.json")
        warmth[hid] = {t.id: round(hall.warmth[t.id], 4) for t in hall.tables}
    write("warmth.json", warmth)

    # 2. A solved plan and the late-RSVP plan on the demo hall.
    hall = api.load_hall(REPO / "data" / "halls" / "lawn_tent.json")
    plan = {"weddingId": WEDDING_ID, "version": 1, **api.solve(guests, hall)}
    write("plan_lawn_tent.json", plan)

    late = json.loads((REPO / "data" / "late_family_sharma.json").read_text(encoding="utf-8"))
    everyone, _, errors = api.parse_guests(api.guests_to_rows(guests) + late["guests"])
    assert not errors
    new = everyone[len(guests) :]
    rsvp = {"weddingId": WEDDING_ID, "version": 2, **api.rsvp(everyone, hall, plan, new)}
    write("plan_rsvp_lawn_tent.json", rsvp)

    # 3. Explain responses for the demo characters (GET /explain/{weddingId}/{guestId}).
    by_id = {g.guest_id: g for g in everyone}
    child = next(g.guest_id for g in guests if g.is_child and g.seated)
    examples = {}
    for gid in ["G001", "G002", "G117", *rsvp["moved"], "G401", "G405", child]:
        if gid in by_id and gid not in examples:
            examples[gid] = api.explain(everyone, hall, rsvp, gid, prev_plan=plan)
    write("explain_examples.json", examples)

    # 4. A plan with a broken rule: the two uncles put at one table by hand.
    broken = dict(plan["assignments"])
    broken["G117"] = broken["G002"]
    scored = api.score_plan(guests, hall, {**plan, "assignments": broken})
    write(
        "plan_conflicts_lawn_tent.json",
        {**plan, "version": 3, "assignments": broken, **scored},
    )

    # 5. Upfront infeasible input: 420 guests for 408 seats (what POST /solve reports).
    extra = [
        {**api.guests_to_rows([guests[0]])[0], "guest_id": f"X{i:03d}", "name": f"Extra {i}"}
        for i in range(26)
    ]
    crowd, _, _ = api.parse_guests(api.guests_to_rows(guests) + extra)
    write("precheck_too_many_guests.json", api.precheck(crowd, hall))
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""CLI: python -m solver <guests.csv> <hall.json> [--json] [--max-steps N] [--time-limit S]

From backend/ (PowerShell):
    py -3.12 -m solver ..\\data\\sample_wedding.csv ..\\data\\halls\\lawn_tent.json
From the repo root:
    $env:PYTHONPATH = "backend"
    py -3.12 -m solver data/sample_wedding.csv data/halls/lawn_tent.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time

from . import api


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m solver", description="Seat a wedding.")
    ap.add_argument("guests_csv")
    ap.add_argument("hall_json")
    ap.add_argument("--json", action="store_true", help="print the plan JSON")
    ap.add_argument("--max-steps", type=int, default=20000)
    ap.add_argument("--time-limit", type=float, default=8.0)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args(argv)

    guests, warnings, errors = api.load_guests_csv(args.guests_csv)
    for w in warnings:
        print(f"warning: row {w['row']}: {w['message']}", file=sys.stderr)
    if errors:
        for e in errors:
            print(f"error: row {e['row']}: {e['message']}", file=sys.stderr)
        return 2
    hall = api.load_hall(args.hall_json)

    start = time.perf_counter()
    plan = api.solve(
        guests, hall, max_steps=args.max_steps, time_limit=args.time_limit, seed=args.seed
    )
    elapsed = time.perf_counter() - start

    if args.json:
        print(json.dumps(plan, indent=2))
        return 0
    s = plan["score"]
    seated = sum(1 for g in guests if g.seated)
    print(f"hall:        {hall.id} ({len(hall.tables)} tables, {hall.total_seats} seats)")
    print(f"guests:      {seated} seated of {len(guests)}")
    print(f"time:        {elapsed:.2f} s")
    print(f"hard breaks: {s['hardBreaks']}")
    print(f"soft score:  {s['soft']}")
    print(f"families together: {s['familiesTogether']}")
    for c in plan["conflicts"]:
        print(f"conflict:    {c['message']} Fix: {c['suggestedFix']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

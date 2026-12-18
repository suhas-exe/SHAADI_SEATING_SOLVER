"""Generate the 3 hall templates in data/halls/ from the layout specs below.

Usage (PowerShell, from the repo root):
    py scripts/generate_halls.py            # writes data/halls/*.json and prints a summary

Tables are laid out on a grid with a centre aisle (bride = left half, groom = right
half), numbered T1, T2, ... row by row from the stage. Positions nearest the door
are left empty as an entrance. Accessible tables are the ones nearest each exit.
Tables of 8 are the non-accessible ones farthest from the stage.

Warmth uses the formula in docs/TRD.md section 3.3 and is only printed here to check
that every hall has clearly warm and clearly cold tables; it is not stored.
Standard library only, no randomness: same specs -> byte-identical files.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

MIN_TABLE_GAP = 90  # minimum distance between table centres

HALLS = [
    {
        # Demo hall: deliberately nearly full (408 seats for 394 seated sample guests)
        # so the late Sharma family forces a few moves. See LANE_B_SOLVER.md 3.2.
        "id": "lawn_tent",
        "name": "Lawn with tent",
        "width": 1000,
        "height": 700,
        "features": [
            {"type": "door", "x": 500, "y": 690},
            {"type": "heater", "x": 230, "y": 172},
            {"type": "heater", "x": 770, "y": 172},
            {"type": "exit", "x": 20, "y": 362},
            {"type": "exit", "x": 980, "y": 362},
            {"type": "stage", "x": 500, "y": 40},
        ],
        "cols": [80, 180, 280, 380, 620, 720, 820, 920],
        "rows": [125, 220, 315, 410, 505, 600],
        "skip_near_door": 6,
        "accessible_per_exit": 2,
        "eights": 6,
    },
    {
        "id": "banquet_hall",
        "name": "Banquet hall",
        "width": 1200,
        "height": 800,
        "features": [
            {"type": "door", "x": 600, "y": 790},
            {"type": "heater", "x": 248, "y": 338},
            {"type": "heater", "x": 952, "y": 338},
            {"type": "heater", "x": 600, "y": 160},
            {"type": "exit", "x": 10, "y": 400},
            {"type": "exit", "x": 1190, "y": 400},
            {"type": "stage", "x": 600, "y": 50},
        ],
        "cols": [90, 195, 300, 405, 510, 690, 795, 900, 1005, 1110],
        "rows": [150, 275, 400, 525, 650],
        "skip_near_door": 4,
        "accessible_per_exit": 3,
        "eights": 4,
    },
    {
        "id": "rooftop_terrace",
        "name": "Rooftop terrace",
        "width": 1000,
        "height": 800,
        "features": [
            {"type": "door", "x": 950, "y": 790},
            {"type": "heater", "x": 230, "y": 195},
            {"type": "heater", "x": 770, "y": 195},
            {"type": "heater", "x": 500, "y": 525},
            {"type": "exit", "x": 20, "y": 415},
            {"type": "exit", "x": 980, "y": 415},
            {"type": "stage", "x": 500, "y": 40},
        ],
        "cols": [80, 180, 280, 380, 620, 720, 820, 920],
        "rows": [140, 250, 360, 470, 580, 690],
        "skip_near_door": 2,
        "accessible_per_exit": 2,
        "eights": 4,
    },
]


def dist(a, b) -> float:
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def features(spec, kind):
    return [f for f in spec["features"] if f["type"] == kind]


def build(spec) -> dict:
    pos = [{"x": x, "y": y} for y in spec["rows"] for x in spec["cols"]]
    doors, exits, stage = features(spec, "door"), features(spec, "exit"), features(spec, "stage")[0]

    # Leave an entrance: drop the positions nearest a door.
    by_door = sorted(pos, key=lambda p: (min(dist(p, d) for d in doors), p["y"], p["x"]))
    skip = {(p["x"], p["y"]) for p in by_door[: spec["skip_near_door"]]}
    pos = [p for p in pos if (p["x"], p["y"]) not in skip]

    tables = [
        {"id": f"T{i}", "x": p["x"], "y": p["y"], "seats": 10, "accessible": False}
        for i, p in enumerate(pos, start=1)
    ]
    for e in exits:
        free = [t for t in tables if not t["accessible"]]
        for t in sorted(free, key=lambda t: (dist(t, e), t["y"], t["x"]))[
            : spec["accessible_per_exit"]
        ]:
            t["accessible"] = True
    free = [t for t in tables if not t["accessible"]]
    for t in sorted(free, key=lambda t: (-dist(t, stage), t["y"], t["x"]))[: spec["eights"]]:
        t["seats"] = 8

    return {
        "id": spec["id"],
        "name": spec["name"],
        "width": spec["width"],
        "height": spec["height"],
        "features": spec["features"],
        "tables": tables,
    }


def warmth(hall: dict) -> dict[str, float]:
    """Same formula as docs/TRD.md 3.3 (solver hall.py and the frontend port must agree)."""
    diag = math.hypot(hall["width"], hall["height"])
    heaters, doors = features(hall, "heater"), features(hall, "door")

    def closeness(t, pts):
        return 1 - min(dist(t, p) for p in pts) / diag if pts else 0.0

    raw = {t["id"]: closeness(t, heaters) - closeness(t, doors) for t in hall["tables"]}
    lo, hi = min(raw.values()), max(raw.values())
    if hi == lo:
        return {k: 0.5 for k in raw}
    return {k: (v - lo) / (hi - lo) for k, v in raw.items()}


def validate(hall: dict) -> None:
    tables = hall["tables"]
    for i, a in enumerate(tables):
        assert a["seats"] in (8, 10)
        assert 0 < a["x"] < hall["width"] and 0 < a["y"] < hall["height"]
        assert a["x"] != hall["width"] / 2, f"{a['id']} sits on the centre line"
        for b in tables[i + 1 :]:
            assert dist(a, b) >= MIN_TABLE_GAP, f"{a['id']} and {b['id']} overlap"
    kinds = [f["type"] for f in hall["features"]]
    assert kinds.count("heater") >= 2 and "door" in kinds and "exit" in kinds and "stage" in kinds
    for side in (lambda t: t["x"] < hall["width"] / 2, lambda t: t["x"] > hall["width"] / 2):
        assert any(side(t) for t in tables)
        assert any(side(t) and t["accessible"] for t in tables)


def render(hall: dict) -> str:
    """JSON with one feature/table per line, so diffs stay readable."""

    def items(xs):
        return ",\n".join(f"    {json.dumps(x)}" for x in xs)

    head = {k: hall[k] for k in ("id", "name", "width", "height")}
    lines = ["{"] + [f"  {json.dumps(k)}: {json.dumps(v)}," for k, v in head.items()]
    lines += ['  "features": [', items(hall["features"]), "  ],"]
    lines += ['  "tables": [', items(hall["tables"]), "  ]", "}", ""]
    return "\n".join(lines)


def summary(hall: dict) -> str:
    t = hall["tables"]
    w = warmth(hall)
    acc = [x for x in t if x["accessible"]]
    warm = sum(v >= 0.67 for v in w.values())
    cold = sum(v <= 0.33 for v in w.values())
    return (
        f"{hall['id']}: {len(t)} tables, {sum(x['seats'] for x in t)} seats "
        f"({sum(x['seats'] == 10 for x in t)}x10 + {sum(x['seats'] == 8 for x in t)}x8); "
        f"accessible {len(acc)} tables / {sum(x['seats'] for x in acc)} seats "
        f"({', '.join(x['id'] for x in acc)}); "
        f"warm>=0.67: {warm}, cold<=0.33: {cold}"
    )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument(
        "--out-dir", type=Path, default=Path(__file__).resolve().parents[1] / "data" / "halls"
    )
    args = ap.parse_args(argv)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for spec in HALLS:
        hall = build(spec)
        validate(hall)
        path = args.out_dir / f"{hall['id']}.json"
        path.write_bytes(render(hall).encode("utf-8"))
        assert json.loads(path.read_text(encoding="utf-8")) == hall
        print(summary(hall), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())

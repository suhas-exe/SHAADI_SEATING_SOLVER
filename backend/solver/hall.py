"""Hall model: tables, warmth, halves and "tables away" distances.

Warmth (docs/TRD.md 3.3, OQ-4) is computed once when the hall is loaded:
    c_heater = 1 - (distance to nearest heater) / D      (0 if no heater)
    c_door   = 1 - (distance to nearest door) / D        (0 if no door)
    raw      = c_heater - c_door,  D = hall diagonal
    warmth   = min-max scaled raw over all tables  (0.5 for all if equal)
Exits are not draughts. The frontend uses the same formula; the two agree to 2 decimals.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path

WARMTH_CALLS = 0  # test hook (UT-WARM-02): compute_warmth runs once per hall load


@dataclass(frozen=True, slots=True)
class Table:
    id: str
    x: float
    y: float
    seats: int
    accessible: bool


@dataclass(slots=True)
class Hall:
    id: str
    name: str
    width: float
    height: float
    features: tuple[dict, ...]
    tables: tuple[Table, ...]
    warmth: dict[str, float] = field(default_factory=dict)
    spacing: float = 100.0  # median nearest-neighbour distance between tables
    _by_id: dict[str, Table] = field(default_factory=dict, repr=False)

    def table(self, table_id: str) -> Table:
        return self._by_id[table_id]

    def has_table(self, table_id: str) -> bool:
        return table_id in self._by_id

    def points(self, kind: str) -> list[tuple[float, float]]:
        return [(f["x"], f["y"]) for f in self.features if f.get("type") == kind]

    def half(self, t: Table) -> str:
        """Bride = left half, groom = right half (OQ-5)."""
        return "bride" if t.x < self.width / 2 else "groom"

    def tables_apart(self, a: Table, b: Table) -> int:
        return round(math.dist((a.x, a.y), (b.x, b.y)) / self.spacing)

    def tables_from_exit(self, t: Table) -> int | None:
        exits = self.points("exit")
        if not exits:
            return None
        return round(min(math.dist((t.x, t.y), e) for e in exits) / self.spacing)

    @property
    def total_seats(self) -> int:
        return sum(t.seats for t in self.tables)


def compute_warmth(tables, width: float, height: float, heaters, doors) -> dict[str, float]:
    global WARMTH_CALLS
    WARMTH_CALLS += 1
    diag = math.hypot(width, height) or 1.0

    def closeness(t: Table, pts) -> float:
        if not pts:
            return 0.0
        return 1 - min(math.dist((t.x, t.y), p) for p in pts) / diag

    raw = {t.id: closeness(t, heaters) - closeness(t, doors) for t in tables}
    if not raw:
        return {}
    lo, hi = min(raw.values()), max(raw.values())
    if math.isclose(hi, lo):
        return {k: 0.5 for k in raw}
    return {k: (v - lo) / (hi - lo) for k, v in raw.items()}


def _spacing(tables) -> float:
    if len(tables) < 2:
        return 100.0
    nearest = sorted(
        min(math.dist((a.x, a.y), (b.x, b.y)) for b in tables if b is not a) for a in tables
    )
    mid = len(nearest) // 2
    s = nearest[mid] if len(nearest) % 2 else (nearest[mid - 1] + nearest[mid]) / 2
    return s or 100.0


def load_hall(path_or_dict) -> Hall:
    """A Hall from a dict (as in data/halls/*.json), a path to such a file, or a Hall."""
    if isinstance(path_or_dict, Hall):
        return path_or_dict
    if isinstance(path_or_dict, dict):
        d = path_or_dict
    else:
        d = json.loads(Path(path_or_dict).read_text(encoding="utf-8"))

    tables = tuple(
        Table(
            id=str(t["id"]),
            x=float(t["x"]),
            y=float(t["y"]),
            seats=int(t["seats"]),
            accessible=bool(t.get("accessible", False)),
        )
        for t in d.get("tables", [])
    )
    if not tables:
        raise ValueError("Hall has no tables.")
    ids = [t.id for t in tables]
    if len(set(ids)) != len(ids):
        raise ValueError("Hall has duplicate table ids.")
    if any(t.seats <= 0 for t in tables):
        raise ValueError("Every table needs at least 1 seat.")

    hall = Hall(
        id=str(d.get("id", "")),
        name=str(d.get("name", "")),
        width=float(d["width"]),
        height=float(d["height"]),
        features=tuple(dict(f) for f in d.get("features", [])),
        tables=tables,
    )
    hall._by_id = {t.id: t for t in tables}
    hall.warmth = compute_warmth(
        tables, hall.width, hall.height, hall.points("heater"), hall.points("door")
    )
    hall.spacing = _spacing(tables)
    return hall

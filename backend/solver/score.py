"""Scoring: the 4 hard and 4 soft rules (LANE_B_SOLVER.md section 6).

    total = 1000 * hardBreaks + soft     (lower is better)

Hard (1000 each): extra guest over capacity; keep-apart pair at one table; wheelchair
user at a non-accessible table; child with no adult/elderly of their family at their
table. A seated guest with no table ("limbo") is also a hard break.
Soft: 10 per extra table a family is split over; 20 * (1 - warmth) per elderly guest;
2 per guest on the wrong half; 15 per moved existing guest (late RSVP only).

`Problem` indexes guests and tables as ints. `State` keeps per-table aggregates so a
move costs O(partners), not O(guests). `full_score` recomputes from scratch and is the
reference the incremental score is tested against (UT-SCORE-01).
"""

from __future__ import annotations

from dataclasses import dataclass

from .hall import Hall
from .model import Guest

HARD = 1000
FAMILY_SPLIT = 10.0
ELDERLY_COLD = 20.0
WRONG_HALF = 2.0
MOVE_COST = 15.0


class Problem:
    """Seated guests and real tables as ints; table index T is the limbo slot (unseated)."""

    def __init__(
        self,
        guests: list[Guest],
        hall: Hall,
        prev: dict[str, str] | None = None,
        locked: dict[str, str] | None = None,
    ):
        self.hall = hall
        self.guests = [g for g in guests if g.seated]
        self.gidx = {g.guest_id: i for i, g in enumerate(self.guests)}
        self.tables = list(hall.tables)
        self.tidx = {t.id: i for i, t in enumerate(self.tables)}
        T = self.T = len(self.tables)
        self.LIMBO = T
        self.cap = [t.seats for t in self.tables] + [10**9]
        self.acc = [t.accessible for t in self.tables] + [True]
        self.warmth = [hall.warmth[t.id] for t in self.tables] + [1.0]
        self.half = [hall.half(t) for t in self.tables] + [""]

        fams: dict[str, int] = {}
        self.fam = [fams.setdefault(g.family_group, len(fams)) for g in self.guests]
        self.family_names = list(fams)
        self.F = len(fams)
        self.members: list[list[int]] = [[] for _ in range(self.F)]
        for i, f in enumerate(self.fam):
            self.members[f].append(i)

        self.grown = [g.is_grown_up for g in self.guests]
        self.child = [g.is_child for g in self.guests]
        self.wc = [g.wheelchair for g in self.guests]
        self.elderly = [g.is_elderly for g in self.guests]
        self.partners = [
            [self.gidx[o] for o in g.keep_apart if o in self.gidx] for g in self.guests
        ]

        # Per guest, per table: elderly warmth + wrong-half cost (limbo costs 0).
        self.base = []
        for i, g in enumerate(self.guests):
            row = []
            for t in range(T):
                c = ELDERLY_COLD * (1 - self.warmth[t]) if self.elderly[i] else 0.0
                if self.half[t] != g.side:
                    c += WRONG_HALF
                row.append(c)
            row.append(0.0)
            self.base.append(row)

        prev = prev or {}
        self.prev = [self.tidx.get(prev.get(g.guest_id, ""), -1) for g in self.guests]
        self.locked = [False] * len(self.guests)
        self.locked_at: dict[int, int] = {}
        for gid, tid in (locked or {}).items():
            if gid in self.gidx and tid in self.tidx:
                self.locked[self.gidx[gid]] = True
                self.locked_at[self.gidx[gid]] = self.tidx[tid]

    def index_assignments(self, assignments: dict[str, str]) -> list[int]:
        """gid -> tid dict to a list of table ints (limbo for missing/unknown)."""
        return [self.tidx.get(assignments.get(g.guest_id, ""), self.LIMBO) for g in self.guests]

    def to_assignments(self, assign: list[int]) -> dict[str, str]:
        return {
            g.guest_id: self.tables[t].id
            for g, t in zip(self.guests, assign, strict=True)
            if t != self.LIMBO
        }


@dataclass
class Score:
    hard: int
    soft: float
    families_together: int

    @property
    def total(self) -> float:
        return HARD * self.hard + self.soft

    def as_dict(self) -> dict:
        return {
            "hardBreaks": self.hard,
            "soft": round(self.soft, 1),
            "familiesTogether": self.families_together,
        }


def full_score(P: Problem, assign: list[int], move_cost: bool = False) -> Score:
    """Reference score from scratch (also used for plans from outside the solver)."""
    L = P.LIMBO
    hard = 0
    soft = 0.0
    count = [0] * (P.T + 1)
    for t in assign:
        count[t] += 1
    hard += count[L]  # seated guests with no table
    hard += sum(max(0, count[t] - P.cap[t]) for t in range(P.T))
    for i, t in enumerate(assign):
        if t == L:
            continue
        hard += sum(1 for p in P.partners[i] if p > i and assign[p] == t)
        if P.wc[i] and not P.acc[t]:
            hard += 1
        if P.child[i] and not any(
            P.grown[j] and assign[j] == t for j in P.members[P.fam[i]] if j != i
        ):
            hard += 1
        soft += P.base[i][t]
        if move_cost and P.prev[i] >= 0 and t != P.prev[i]:
            soft += MOVE_COST
    together = 0
    for members in P.members:
        used = {assign[j] for j in members if assign[j] != L}
        soft += FAMILY_SPLIT * max(0, len(used) - 1)
        if len(members) >= 2 and len(used) == 1 and all(assign[j] != L for j in members):
            together += 1
    return Score(hard, soft, together)


class State:
    """Assignment plus per-table aggregates for O(1)-ish move deltas."""

    def __init__(self, P: Problem, assign: list[int], move_cost: bool = False):
        self.P = P
        self.move_cost = move_cost
        self.assign = list(assign)
        T1 = P.T + 1
        self.count = [0] * T1
        self.grown_ft = [0] * (P.F * T1)  # adults+elderly of family f at table t
        self.kid_ft = [0] * (P.F * T1)
        self.fam_ft = [0] * (P.F * T1)
        self.used = [0] * P.F  # real tables used per family
        self.moved = 0
        for i, t in enumerate(self.assign):
            self._add(i, t)
            if P.prev[i] >= 0 and t != P.prev[i]:
                self.moved += 1
        s = full_score(P, self.assign, move_cost)
        self.hard, self.soft = s.hard, s.soft

    def _add(self, i: int, t: int) -> None:
        P = self.P
        k = P.fam[i] * (P.T + 1) + t
        self.count[t] += 1
        if t != P.LIMBO and self.fam_ft[k] == 0:
            self.used[P.fam[i]] += 1
        self.fam_ft[k] += 1
        if P.grown[i]:
            self.grown_ft[k] += 1
        elif P.child[i]:
            self.kid_ft[k] += 1

    def _remove(self, i: int, t: int) -> None:
        P = self.P
        k = P.fam[i] * (P.T + 1) + t
        self.count[t] -= 1
        self.fam_ft[k] -= 1
        if t != P.LIMBO and self.fam_ft[k] == 0:
            self.used[P.fam[i]] -= 1
        if P.grown[i]:
            self.grown_ft[k] -= 1
        elif P.child[i]:
            self.kid_ft[k] -= 1

    def _child_pen(self, k: int, t: int) -> int:
        if t == self.P.LIMBO:
            return 0
        return self.kid_ft[k] if self.grown_ft[k] == 0 else 0

    def move(self, i: int, b: int) -> tuple[int, float]:
        """Move guest i to table b; apply it and return (d_hard, d_soft)."""
        a = self.assign[i]
        if a == b:
            return 0, 0.0
        P = self.P
        L = P.LIMBO
        T1 = P.T + 1
        f = P.fam[i]
        ka, kb = f * T1 + a, f * T1 + b
        dh = 0
        ds = 0.0

        # capacity (limbo: every guest there is a break)
        ca, cb = self.count[a], self.count[b]
        if a == L:
            dh -= 1
        else:
            dh += max(0, ca - 1 - P.cap[a]) - max(0, ca - P.cap[a])
        if b == L:
            dh += 1
        else:
            dh += max(0, cb + 1 - P.cap[b]) - max(0, cb - P.cap[b])
        # keep apart
        for p in P.partners[i]:
            tp = self.assign[p]
            if tp == a and a != L:
                dh -= 1
            elif tp == b and b != L:
                dh += 1
        # wheelchair
        if P.wc[i]:
            dh += (not P.acc[b]) - (not P.acc[a])
        # child without family adult (both tables), family split, then apply
        before = self._child_pen(ka, a) + self._child_pen(kb, b)
        used_before = self.used[f]
        self._remove(i, a)
        self._add(i, b)
        dh += self._child_pen(ka, a) + self._child_pen(kb, b) - before
        ds += FAMILY_SPLIT * (max(0, self.used[f] - 1) - max(0, used_before - 1))
        # elderly warmth + side
        ds += P.base[i][b] - P.base[i][a]
        # late-RSVP move cost
        pv = P.prev[i]
        if pv >= 0:
            d = (b != pv) - (a != pv)
            self.moved += d
            if self.move_cost:
                ds += MOVE_COST * d

        self.assign[i] = b
        self.hard += dh
        self.soft += ds
        return dh, ds

    @property
    def total(self) -> float:
        return HARD * self.hard + self.soft

    def free(self, t: int) -> int:
        return self.P.cap[t] - self.count[t]

    def score(self) -> Score:
        together = sum(
            1
            for f, members in enumerate(self.P.members)
            if len(members) >= 2
            and self.used[f] == 1
            and self.fam_ft[f * (self.P.T + 1) + self.P.LIMBO] == 0
        )
        return Score(self.hard, self.soft, together)

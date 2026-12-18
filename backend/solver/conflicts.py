"""Conflicts with suggested fixes, and the hard-rule check for a manual move.

Conflict shape (contract.md, OQ-1):
    {"rule": "keep_apart", "guestIds": ["G002", "G117"], "tableId": "T9",
     "message": "Raju Verma and Mohan Verma must be kept apart but both sit at T9.",
     "suggestedFix": "Move Mohan Verma to T11 (free seat, no clash)."}
rule: capacity | keep_apart | wheelchair | child_adult | rsvp_move_cap | infeasible_input
"""

from __future__ import annotations

import math
import re

from .hall import Hall
from .model import Guest

ADD_TABLE = "Add 1 table of 10."


def conflict(rule: str, guest_ids, table_id, message: str, fix: str) -> dict:
    return {
        "rule": rule,
        "guestIds": list(guest_ids),
        "tableId": table_id,
        "message": message,
        "suggestedFix": fix,
    }


def family_label(family_group: str) -> str:
    """SHARMA_1 -> "Sharma"; SOLO_G001 -> "" (no family)."""
    if family_group.startswith("SOLO_"):
        return ""
    return re.sub(r"_\d+$", "", family_group).replace("_", " ").title()


def family_phrase(family_group: str) -> str:
    label = family_label(family_group)
    return f"the {label} family" if label else "their family"


def join_names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


class Seating:
    """Seated guests and a plan's assignments, indexed by table."""

    def __init__(self, guests: list[Guest], hall: Hall, assignments: dict[str, str]):
        self.hall = hall
        self.by_id = {g.guest_id: g for g in guests}
        self.assignments = {
            gid: tid
            for gid, tid in assignments.items()
            if gid in self.by_id and self.by_id[gid].seated
        }
        self.at: dict[str, list[str]] = {t.id: [] for t in hall.tables}
        for gid, tid in self.assignments.items():
            self.at.setdefault(tid, []).append(gid)

    def grown_family_at(self, g: Guest, tid: str, exclude: str = "") -> list[str]:
        return [
            o
            for o in self.at.get(tid, [])
            if o != exclude
            and o != g.guest_id
            and self.by_id[o].family_group == g.family_group
            and self.by_id[o].is_grown_up
        ]

    def move_breaches(self, gid: str, tid: str) -> list[dict]:
        """Hard-rule breaches that moving `gid` to table `tid` would cause."""
        g = self.by_id[gid]
        hall = self.hall
        if not hall.has_table(tid):
            return [conflict("capacity", [gid], tid, f"There is no table {tid}.", "Pick a table.")]
        a = self.assignments.get(gid)
        if a == tid:
            return []
        t = hall.table(tid)
        out = []
        taken = len([o for o in self.at.get(tid, []) if o != gid])
        if taken >= t.seats:
            out.append(
                conflict(
                    "capacity",
                    [gid],
                    tid,
                    f"{tid} is full ({taken}/{t.seats}).",
                    "Pick a table with a free seat.",
                )
            )
        if g.wheelchair and not t.accessible:
            out.append(
                conflict(
                    "wheelchair",
                    [gid],
                    tid,
                    f"{g.name} uses a wheelchair but {tid} isn't accessible.",
                    "Pick an accessible table.",
                )
            )
        for o in g.keep_apart:
            if self.assignments.get(o) == tid:
                other = self.by_id[o].name
                out.append(
                    conflict(
                        "keep_apart",
                        [gid, o],
                        tid,
                        f"{g.name} and {other} must be kept apart, and {other} sits at {tid}.",
                        "Pick another table.",
                    )
                )
        if g.is_child and not self.grown_family_at(g, tid):
            fam = family_phrase(g.family_group)
            out.append(
                conflict(
                    "child_adult",
                    [gid],
                    tid,
                    f"{g.name} would sit without an adult from {fam} at {tid}.",
                    f"Pick a table with an adult from {fam}.",
                )
            )
        if g.is_grown_up and a is not None:
            kids = [
                o
                for o in self.at.get(a, [])
                if self.by_id[o].family_group == g.family_group and self.by_id[o].is_child
            ]
            if kids and not self.grown_family_at(g, a, exclude=gid):
                fam = family_phrase(g.family_group)
                names = join_names([self.by_id[k].name for k in kids])
                out.append(
                    conflict(
                        "child_adult",
                        [gid, *kids],
                        a,
                        f"{names} would be left without an adult from {fam} at {a}.",
                        "Move the children too, or keep another adult with them.",
                    )
                )
        return out

    def free_table_for(self, gid: str, near: str | None = None, want=None) -> str | None:
        """A table with a free seat where `gid` breaks no hard rule (nearest first)."""
        tables = list(self.hall.tables)
        if near and self.hall.has_table(near):
            c = self.hall.table(near)
            tables.sort(key=lambda t: (math.dist((t.x, t.y), (c.x, c.y)), t.id))
        for t in tables:
            if t.id == self.assignments.get(gid) or (want and not want(t)):
                continue
            if not self.move_breaches(gid, t.id):
                return t.id
        return None

    def move_fix(self, gid: str, near: str | None, fallback: str) -> str:
        t = self.free_table_for(gid, near)
        return f"Move {self.by_id[gid].name} to {t} (free seat, no clash)." if t else fallback


def plan_conflicts(guests: list[Guest], hall: Hall, assignments: dict[str, str]) -> list[dict]:
    """One conflict per broken hard-rule instance, each with a suggested fix."""
    s = Seating(guests, hall, assignments)
    out = []
    seated = [g for g in guests if g.seated]

    for g in seated:
        tid = s.assignments.get(g.guest_id)
        if tid is None or not hall.has_table(tid):
            fix = s.move_fix(g.guest_id, None, ADD_TABLE)
            out.append(conflict("capacity", [g.guest_id], None, f"{g.name} has no seat.", fix))

    for t in hall.tables:
        here = s.at.get(t.id, [])
        if len(here) > t.seats:
            # Suggest moving someone easy to move: not a wheelchair user, not a child.
            easy = sorted(
                here,
                key=lambda o: (s.by_id[o].wheelchair, s.by_id[o].is_child, o),
            )
            fix = ADD_TABLE
            for o in easy:
                t2 = s.free_table_for(o, t.id)
                if t2:
                    fix = f"Move {s.by_id[o].name} to {t2} (free seat, no clash)."
                    break
            out.append(
                conflict(
                    "capacity",
                    here,
                    t.id,
                    f"{t.id} has {len(here)} guests for {t.seats} seats.",
                    fix,
                )
            )

    done = set()
    for g in seated:
        tid = s.assignments.get(g.guest_id)
        if tid is None:
            continue
        for o in g.keep_apart:
            pair = tuple(sorted((g.guest_id, o)))
            if pair in done or s.assignments.get(o) != tid:
                continue
            done.add(pair)
            a, b = (s.by_id[x] for x in pair)
            fix = s.move_fix(b.guest_id, tid, "")
            if not fix:
                fix = s.move_fix(a.guest_id, tid, ADD_TABLE)
            out.append(
                conflict(
                    "keep_apart",
                    list(pair),
                    tid,
                    f"{a.name} and {b.name} must be kept apart but both sit at {tid}.",
                    fix,
                )
            )

    for g in seated:
        tid = s.assignments.get(g.guest_id)
        if tid is None or not hall.has_table(tid):
            continue
        if g.wheelchair and not hall.table(tid).accessible:
            t2 = s.free_table_for(g.guest_id, tid, want=lambda t: t.accessible)
            fix = (
                f"Move {g.name} to {t2} (free seat, no clash)."
                if t2
                else f"Mark {tid} as accessible."
            )
            out.append(
                conflict(
                    "wheelchair",
                    [g.guest_id],
                    tid,
                    f"{g.name} uses a wheelchair but {tid} isn't accessible.",
                    fix,
                )
            )
        if g.is_child and not s.grown_family_at(g, tid):
            fam = family_phrase(g.family_group)
            fix = f"Seat an adult from {fam} at {tid}."
            adults = [
                o
                for o, t2 in s.assignments.items()
                if s.by_id[o].family_group == g.family_group and s.by_id[o].is_grown_up
            ]
            for o in adults:
                t2 = s.assignments[o]
                if not s.move_breaches(g.guest_id, t2):
                    fix = f"Move {g.name} to {t2} (free seat, with {s.by_id[o].name})."
                    break
            out.append(
                conflict(
                    "child_adult",
                    [g.guest_id],
                    tid,
                    f"{g.name} has no adult from {fam} at {tid}.",
                    fix,
                )
            )
    return out

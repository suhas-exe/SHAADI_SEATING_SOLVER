"""Explain a seat in plain English (LANE_B_SOLVER.md section 8)."""

from __future__ import annotations

from .conflicts import Seating, family_label, family_phrase
from .hall import Hall
from .model import Guest

WARM = 0.67
COLD = 0.33


def _tables(n: int, what: str) -> str:
    return f"{n} table{'s' if n != 1 else ''} {what}"


def explain(
    guests: list[Guest],
    hall: Hall,
    plan: dict,
    guest_id: str,
    prev_plan: dict | None = None,
) -> dict:
    by_id = {g.guest_id: g for g in guests}
    if guest_id not in by_id:
        raise KeyError(f"Guest {guest_id} not found.")
    g = by_id[guest_id]
    assignments = plan.get("assignments", {})
    tid = assignments.get(guest_id)
    if not g.seated:
        return {"guestId": guest_id, "tableId": None, "reasons": ["Not seated (RSVP no)"]}
    if tid is None or not hall.has_table(tid):
        return {"guestId": guest_id, "tableId": None, "reasons": ["No seat yet"]}

    s = Seating(guests, hall, assignments)
    t = hall.table(tid)
    here = s.at.get(tid, [])
    label = family_label(g.family_group)
    reasons = [f"Table {tid} ({t.seats} seats, {len(here)} taken)"]

    w = hall.warmth.get(tid, 0.5)
    if w >= WARM:
        reasons.append(f"Warm zone (warmth {w:.2f})")
    elif w <= COLD:
        reasons.append(f"Cold zone near the door (warmth {w:.2f})")
    elif g.is_elderly:
        reasons.append(f"Mild zone (warmth {w:.2f})")

    family = [
        o
        for o, ot in s.assignments.items()
        if o != guest_id and by_id[o].family_group == g.family_group
    ]
    if family and label:
        n = len(family)
        k = sum(1 for o in family if s.assignments[o] == tid)
        if n == 1:
            reasons.append(
                f"Sitting with the other {label} family member"
                if k
                else f"The other {label} family member sits at {s.assignments[family[0]]}"
            )
        elif k == n:
            reasons.append(f"Sitting with all {n} other {label} family members")
        else:
            reasons.append(f"Sitting with {k} of {n} other {label} family members")

    if g.wheelchair and t.accessible:
        d = hall.tables_from_exit(t)
        if d is None:
            reasons.append("Accessible table")
        elif d == 0:
            reasons.append("Accessible table, next to the exit")
        else:
            reasons.append(f"Accessible table, {_tables(d, 'from the exit')}")

    for o in g.keep_apart:
        ot = s.assignments.get(o)
        if ot is None or ot == tid:
            continue
        d = hall.tables_apart(t, hall.table(ot))
        name = by_id[o].name
        if d == 0:
            reasons.append(f"At a different table from {name} (keep apart)")
        else:
            reasons.append(f"{_tables(d, 'away')} from {name} (keep apart)")

    if g.is_child and s.grown_family_at(g, tid):
        reasons.append(f"Sitting with an adult from {family_phrase(g.family_group)}")

    half = hall.half(t)
    if half == g.side:
        reasons.append(f"On the {g.side}'s side of the hall")
    else:
        reasons.append(f"On the {half}'s side of the hall, not the {g.side}'s")

    if guest_id in set(plan.get("locked", [])):
        reasons.append("Pinned here by the planner")

    if prev_plan:
        before = prev_plan.get("assignments", {}).get(guest_id)
        if before and before != tid:
            new = [o for o in assignments if o not in prev_plan.get("assignments", {})]
            fams = {by_id[o].family_group for o in new if o in by_id}
            who = (
                family_phrase(next(iter(fams)))
                if len(fams) == 1 and family_label(next(iter(fams)))
                else "the late guests"
            )
            reasons.append(f"Moved from {before} to make room for {who}")

    # Broken hard rules at this table.
    if len(here) > t.seats:
        reasons.append(f"Breaks: {tid} has {len(here)} guests for {t.seats} seats")
    for o in g.keep_apart:
        if s.assignments.get(o) == tid:
            reasons.append(f"Breaks: keep apart with {by_id[o].name} (both at {tid})")
    if g.wheelchair and not t.accessible:
        reasons.append(f"Breaks: wheelchair user at a non-accessible table ({tid})")
    if g.is_child and not s.grown_family_at(g, tid):
        reasons.append(f"Breaks: no adult from {family_phrase(g.family_group)} at {tid}")

    return {"guestId": guest_id, "tableId": tid, "reasons": reasons}

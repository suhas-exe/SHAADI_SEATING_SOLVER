"""Upfront infeasibility checks (LANE_B_SOLVER.md section 9). Any hit: no solving."""

from __future__ import annotations

import math

from .conflicts import conflict, family_label, family_phrase, join_names
from .hall import Hall
from .model import Guest


def _first(name: str) -> str:
    return name.split()[0]


def precheck(guests: list[Guest], hall: Hall) -> list[dict]:
    seated = [g for g in guests if g.seated]
    out = []

    seats = hall.total_seats
    if len(seated) > seats:
        extra = math.ceil((len(seated) - seats) / 10)
        out.append(
            conflict(
                "infeasible_input",
                [],
                None,
                f"{len(seated)} guests, {seats} seats.",
                f"Add {extra} {'table' if extra == 1 else 'tables'} of 10.",
            )
        )

    wheel = [g.guest_id for g in seated if g.wheelchair]
    acc = sum(t.seats for t in hall.tables if t.accessible)
    if len(wheel) > acc:
        # Suggest the non-accessible tables nearest an exit until the seats are enough.
        exits = hall.points("exit") or [(hall.width / 2, hall.height)]
        cands = sorted(
            (t for t in hall.tables if not t.accessible),
            key=lambda t: (min(math.dist((t.x, t.y), e) for e in exits), t.id),
        )
        short, picked = len(wheel) - acc, []
        for t in cands:
            if short <= 0:
                break
            picked.append(t.id)
            short -= t.seats
        out.append(
            conflict(
                "infeasible_input",
                wheel,
                None,
                f"{len(wheel)} wheelchair users, {acc} accessible seats.",
                (
                    f"Mark {join_names(picked)} as accessible."
                    if picked
                    else "Add an accessible table."
                ),
            )
        )

    families: dict[str, list[Guest]] = {}
    for g in seated:
        families.setdefault(g.family_group, []).append(g)
    for fam, members in families.items():
        adults = [g for g in members if g.is_grown_up]
        for child in (g for g in members if g.is_child):
            if not adults:
                out.append(
                    conflict(
                        "infeasible_input",
                        [child.guest_id],
                        None,
                        f"Child {child.name} ({child.guest_id}) has no adult from the "
                        f"{fam} family.",
                        f"Add an adult from {fam} or change the age group.",
                    )
                )
            elif all(a.guest_id in child.keep_apart for a in adults):
                label = family_label(fam) or fam
                if len(adults) == 1:
                    a = adults[0]
                    msg = (
                        f"{child.name} must sit with an adult of {family_phrase(fam)} but must "
                        f"be kept apart from {a.name}, the only adult."
                    )
                    fix = (
                        f"Remove the keep-apart between {_first(child.name)} and "
                        f"{_first(a.name)}, or add another {label} adult."
                    )
                else:
                    msg = (
                        f"{child.name} must sit with an adult of {family_phrase(fam)} but must "
                        f"be kept apart from all of them."
                    )
                    fix = f"Remove one of {_first(child.name)}'s keep-apart links."
                out.append(
                    conflict(
                        "infeasible_input",
                        [child.guest_id, *(a.guest_id for a in adults)],
                        None,
                        msg,
                        fix,
                    )
                )
    return out

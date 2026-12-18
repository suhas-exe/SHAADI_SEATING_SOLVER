"""Late RSVP with minimal change (LANE_B_SOLVER.md 7.3).

Start from the saved plan; existing guests stay put unless moving them is the only way.
1. Empty seats first: seat the family in free seats (children always with a family
   adult). No new hard break -> nobody moves.
2. Minimal moves: for each candidate table, move the cheapest existing guests away
   (never locked, wheelchair or elderly guests; each to a seat that breaks no hard
   rule), seat the family (or its wheelchair user) there, and the rest in free seats.
   Every moved existing guest costs 15; at most `max_moves` of them. Best plan wins.
3. A short anneal polishes the new and moved guests only, never exceeding the cap.
4. Nothing works within the cap -> the previous plan, unchanged, plus an
   `rsvp_move_cap` conflict suggesting "Add 1 table of 10" (OQ-14).
"""

from __future__ import annotations

import random

from .anneal import anneal
from .conflicts import ADD_TABLE, conflict, family_phrase, plan_conflicts
from .greedy import place_family
from .hall import Hall
from .model import Guest
from .score import Problem, State, full_score

POLISH_STEPS = 2000
CANDIDATE_TABLES = 16  # per family group, fewest seats short first


def _copy(st: State) -> State:
    return State(st.P, st.assign, st.move_cost)


def _seat_in_free_seats(st: State, members: list[int], target_hard: int) -> State | None:
    trial = _copy(st)
    left = place_family(trial, list(members), list(range(st.P.T)), allow_overflow=False)
    if left or trial.hard > target_hard:
        return None
    return trial


def _with_moves(
    st: State,
    members: list[int],
    group: list[int],
    t: int,
    target_hard: int,
    max_moves: int,
    is_new: set[int],
) -> State | None:
    P = st.P
    trial = _copy(st)
    need = len(group) - trial.free(t)
    if trial.moved + max(0, need) > max_moves:
        return None
    for _ in range(max(0, need)):
        best = None
        victims = [
            i
            for i, ti in enumerate(trial.assign)
            if ti == t
            and i not in is_new
            and P.prev[i] >= 0
            and not P.locked[i]
            and not P.wc[i]
            and not P.elderly[i]
        ]
        for v in victims:
            for b in range(P.T):
                if b == t or trial.free(b) <= 0:
                    continue
                dh, ds = trial.move(v, b)
                trial.move(v, t)
                if dh > 0:
                    continue
                if best is None or (ds, v, b) < best:
                    best = (ds, v, b)
        if best is None:
            return None
        trial.move(best[1], best[2])
    for i in group:
        trial.move(i, t)
    rest = [i for i in members if i not in group]
    if rest and place_family(trial, rest, list(range(P.T)), allow_overflow=False):
        return None
    trial = _copy(trial)  # drop float drift from the tried-and-undone moves
    if trial.hard > target_hard or trial.moved > max_moves:
        return None
    return trial


def _groups(P: Problem, members: list[int]) -> list[list[int]]:
    """Whole family; and, for a wheelchair user, just them (plus their children if
    they are the only adult), so only the accessible seat has to be freed."""
    groups = [list(members)]
    wc = [i for i in members if P.wc[i]]
    if wc and len(wc) < len(members):
        kids = [i for i in members if P.child[i]]
        others = [i for i in members if P.grown[i] and not P.wc[i]]
        groups.append(wc + (kids if kids and not others else []))
    return groups


def rsvp(
    guests: list[Guest],
    hall: Hall,
    prev_plan: dict,
    new_guests: list[Guest],
    *,
    max_moves: int = 5,
    seed: int = 42,
) -> dict:
    prev_assign = dict(prev_plan.get("assignments", {}))
    locked_ids = [g for g in prev_plan.get("locked", []) if g in prev_assign]
    P = Problem(
        guests,
        hall,
        prev=prev_assign,
        locked={g: prev_assign[g] for g in locked_ids},
    )
    L = P.LIMBO
    st = State(P, P.index_assignments(prev_assign), move_cost=True)
    waiting = [i for i, t in enumerate(st.assign) if t == L]
    is_new = set(waiting)

    families: dict[int, list[int]] = {}
    for i in waiting:
        families.setdefault(P.fam[i], []).append(i)
    order = sorted(
        families, key=lambda f: (not any(P.wc[i] for i in families[f]), -len(families[f]), f)
    )

    for f in order:
        members = families[f]
        target_hard = st.hard - len(members)  # same breaks as before, family seated
        trial = _seat_in_free_seats(st, members, target_hard)
        if trial is None:
            best = None
            for group in _groups(P, members):
                tables = [t for t in range(P.T) if not any(P.wc[i] for i in group) or P.acc[t]]
                tables.sort(key=lambda t: (len(group) - st.free(t), t))
                for t in tables[:CANDIDATE_TABLES]:
                    c = _with_moves(st, members, group, t, target_hard, max_moves, is_new)
                    if c is not None and (best is None or c.total < best.total - 1e-9):
                        best = c
            trial = best
        if trial is None:
            return _rejected(guests, hall, prev_plan, P, members, max_moves)
        st = trial

    if POLISH_STEPS:
        movable = sorted(
            i
            for i in range(len(P.guests))
            if i in is_new or (P.prev[i] >= 0 and st.assign[i] != P.prev[i])
        )
        best, _ = anneal(
            st, random.Random(seed), POLISH_STEPS, 1.0, movable=movable, max_moved=max_moves
        )
        st = State(P, best, move_cost=True)

    score = full_score(P, st.assign, move_cost=True)
    assignments = P.to_assignments(st.assign)
    moved = sorted(
        g.guest_id for i, g in enumerate(P.guests) if P.prev[i] >= 0 and st.assign[i] != P.prev[i]
    )
    return {
        "assignments": assignments,
        "locked": sorted(locked_ids),
        "score": score.as_dict(),
        "moved": moved,
        "conflicts": plan_conflicts(guests, hall, assignments) if score.hard else [],
    }


def _rejected(guests, hall, prev_plan, P: Problem, members: list[int], max_moves: int) -> dict:
    ids = [P.guests[i].guest_id for i in members]
    fam = family_phrase(P.guests[members[0]].family_group)
    who = fam[0].upper() + fam[1:] if fam.startswith("the ") else "The late guests"
    prev_score = prev_plan.get("score")
    if not prev_score:
        Pp = Problem([g for g in guests if g.guest_id not in set(ids)], hall)
        prev_score = full_score(
            Pp, Pp.index_assignments(prev_plan.get("assignments", {}))
        ).as_dict()
    return {
        "assignments": dict(prev_plan.get("assignments", {})),
        "locked": list(prev_plan.get("locked", [])),
        "score": prev_score,
        "moved": [],
        "conflicts": [
            conflict(
                "rsvp_move_cap",
                ids,
                None,
                f"{who} can't be seated without moving more than {max_moves} guests.",
                ADD_TABLE,
            )
        ],
    }

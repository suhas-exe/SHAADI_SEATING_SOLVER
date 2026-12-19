"""Late RSVP with minimal change (LANE_B_SOLVER.md 7.3).

Start from the saved plan; existing guests stay put unless moving them is the only way.
1. Together first: seat the whole family at one table, using its free seats and, if
   that table is short, moving the cheapest existing guests away (never locked,
   wheelchair or elderly guests; each to a seat that breaks no hard rule). Every
   moved existing guest costs 15; at most `max_moves` of them. Best plan wins, so a
   table with enough free seats (0 moves) beats one that needs moves.
2. Otherwise (say a family of 12, or a wheelchair user whose accessible tables are all
   full) the family is split as little as possible. Candidates: the family in free
   seats across tables (children always with a family adult); and, for a wheelchair
   user, them plus as many relatives as fit at an accessible table (moving guests as
   in 1), the rest together nearby. Fewest tables wins, then fewest relatives
   sitting alone, then the lowest score.
3. A short anneal polishes the moved guests only, never exceeding the cap. Late
   guests stay where 1 or 2 put them, so the polish can't split their family to save
   a move.
4. Nothing works within the cap -> the previous plan, unchanged, plus an
   `rsvp_move_cap` conflict suggesting "Add 1 table of 10" (OQ-14).

Why together beats fewer moves: under the frozen penalties a split costs 10 and a
move 15, so pure scoring would leave a late wheelchair grandmother alone at another
table to save one move. A family arriving together should sit together.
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


def _best_at_one_table(
    st: State,
    members: list[int],
    group: list[int],
    target_hard: int,
    max_moves: int,
    is_new: set[int],
) -> State | None:
    """Best plan with `group` at one table (the rest of `members` in free seats)."""
    P = st.P
    tables = [t for t in range(P.T) if not any(P.wc[i] for i in group) or P.acc[t]]
    tables.sort(key=lambda t: (len(group) - st.free(t), t))
    best = None
    for t in tables[:CANDIDATE_TABLES]:
        c = _with_moves(st, members, group, t, target_hard, max_moves, is_new)
        if c is not None and _better(c, best, members):
            best = c
    return best


def _split_key(st: State, members: list[int]) -> tuple[int, int]:
    """(tables the late family uses, members with no relative at their table)."""
    at: dict[int, int] = {}
    for i in members:
        at[st.assign[i]] = at.get(st.assign[i], 0) + 1
    return len(at), sum(1 for i in members if at[st.assign[i]] == 1)


def _better(c: State, best: State | None, members: list[int]) -> bool:
    """Fewest tables for the late family, then fewest members alone, then lowest total."""
    if best is None:
        return True
    a, b = _split_key(c, members), _split_key(best, members)
    return a < b or (a == b and c.total < best.total - 1e-9)


def _part_groups(P: Problem, members: list[int]) -> list[list[int]]:
    """For a family with a wheelchair user: them plus k relatives, largest k first,
    taking children first or adults first, so only an accessible table has to be
    (partly) freed. The rest of the family sits elsewhere."""
    wc = [i for i in members if P.wc[i]]
    if not wc or len(wc) == len(members):
        return []
    kids = [i for i in members if P.child[i] and not P.wc[i]]
    adults = [i for i in members if not P.child[i] and not P.wc[i]]
    groups, seen = [], set()
    for k in range(len(kids) + len(adults) - 1, -1, -1):
        for order in (kids + adults, adults + kids):
            group = wc + order[:k]
            if frozenset(group) not in seen:
                seen.add(frozenset(group))
                groups.append(group)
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
        trial = _best_at_one_table(st, members, members, target_hard, max_moves, is_new)
        if trial is None:
            trial = _seat_in_free_seats(st, members, target_hard)
            for group in _part_groups(P, members):
                c = _best_at_one_table(st, members, group, target_hard, max_moves, is_new)
                if c is not None and _better(c, trial, members):
                    trial = c
        if trial is None:
            return _rejected(guests, hall, prev_plan, P, members, max_moves)
        st = trial

    if POLISH_STEPS:
        movable = sorted(
            i for i in range(len(P.guests)) if P.prev[i] >= 0 and st.assign[i] != P.prev[i]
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

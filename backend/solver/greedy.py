"""Greedy start (LANE_B_SOLVER.md 7.1).

Locked guests go first. Then whole families, wheelchair families first and then
largest first: each family goes to the one table with room for all of them that adds
the least score (real score deltas, so elderly get warm tables, sides get their half,
keep-apart partners are avoided). A family that fits nowhere is split: the first chunk
(wheelchair users, an adult, then the children) goes to the roomiest table that suits it,
so children stay with a family adult. Solo guests come last and fill the gaps.

Non-wheelchair guests pay a small extra cost at accessible tables in the greedy only,
to keep those seats for the families that need them.
"""

from __future__ import annotations

import random

from .score import HARD, Problem, State

RESERVE = 3.0  # greedy-only cost per non-wheelchair guest at an accessible table


def order_members(P: Problem, members: list[int]) -> list[int]:
    """Wheelchair users first, then (if needed) one adult, then children, then the rest."""
    wc = [i for i in members if P.wc[i]]
    rest = [i for i in members if not P.wc[i]]
    kids = [i for i in rest if P.child[i]]
    grown = sorted((i for i in rest if P.grown[i]), key=lambda i: not P.elderly[i])
    out = list(wc)
    if kids and grown and not any(P.grown[i] for i in wc):
        out.append(grown.pop(0))
    return out + kids + grown


def _try(st: State, group: list[int], t: int) -> tuple[int, float]:
    """(hard, soft) change of moving `group` to table t (applied, then undone)."""
    olds = [st.assign[i] for i in group]
    dh, ds = 0, 0.0
    for i in group:
        h, s = st.move(i, t)
        dh += h
        ds += s
    for i, o in zip(reversed(group), reversed(olds), strict=True):
        st.move(i, o)
    return dh, ds


def _cost(st: State, group: list[int], t: int) -> float:
    dh, ds = _try(st, group, t)
    return HARD * dh + ds


def _reserve(P: Problem, group: list[int], t: int) -> float:
    if not P.acc[t] or any(P.wc[i] for i in group):
        return 0.0
    return RESERVE * len(group)


def place_family(
    st: State,
    members: list[int],
    tables: list[int],
    rng: random.Random | None = None,
    allow_overflow: bool = True,
) -> list[int]:
    """Seat `members` (currently in limbo) on `tables`; returns those left in limbo."""
    P = st.P
    remaining = order_members(P, members)
    jitter = (lambda: rng.random() * 1e-6) if rng else (lambda: 0.0)
    while remaining:
        cands = [t for t in tables if st.free(t) > 0]
        if not cands:
            if not allow_overflow:
                return remaining
            cands = list(tables)
            fits = cands
        else:
            fits = [t for t in cands if st.free(t) >= len(remaining)]
        # A table "fits" only if the whole group can sit there without a hard break
        # (e.g. a wheelchair family is split rather than seated at a normal table).
        tried = {t: _try(st, remaining, t) for t in fits}
        clean = [t for t in fits if tried[t][0] <= 0]
        if clean or (fits and len(remaining) == 1):
            pick = clean or fits
            t = min(
                pick,
                key=lambda t: (
                    HARD * tried[t][0] + tried[t][1] + _reserve(P, remaining, t) + jitter(),
                    t,
                ),
            )
            for i in remaining:
                st.move(i, t)
            return []
        # Split: the roomiest suitable table takes the first chunk.
        pool = cands
        if P.wc[remaining[0]]:
            pool = [t for t in cands if P.acc[t]] or cands

        def key(t: int, remaining: list[int] = remaining) -> tuple:
            chunk = remaining[: st.free(t)]
            return (-st.free(t), _cost(st, chunk, t) + _reserve(P, chunk, t) + jitter(), t)

        t = min(pool, key=key)
        chunk, remaining = remaining[: st.free(t)], remaining[st.free(t) :]
        for i in chunk:
            st.move(i, t)
    return []


def greedy(
    P: Problem,
    rng: random.Random | None = None,
    state: State | None = None,
    tables: list[int] | None = None,
    allow_overflow: bool = True,
) -> State:
    """Seat everyone in limbo. Starts from `state` if given (e.g. a saved plan)."""
    L = P.LIMBO
    if state is None:
        state = State(P, [L] * len(P.guests))
        for i, t in sorted(P.locked_at.items()):
            state.move(i, t)
    tables = list(range(P.T)) if tables is None else tables

    waiting: dict[int, list[int]] = {}
    for i, t in enumerate(state.assign):
        if t == L and not P.locked[i]:
            waiting.setdefault(P.fam[i], []).append(i)

    # Wheelchair users first, spread over the accessible tables (roomiest first), so
    # every one of them gets an accessible seat before families fill those tables.
    # A wheelchair user who is their family's only adult takes the children along.
    acc_tables = [t for t in tables if P.acc[t]]
    wc_units = []
    for members in waiting.values():
        wc = [i for i in members if P.wc[i]]
        if not wc:
            continue
        kids = [i for i in members if P.child[i]]
        other_adults = [i for i in members if P.grown[i] and not P.wc[i]]
        wc_units.append(wc + (kids if kids and not other_adults else []))
    wc_units.sort(key=lambda u: (-len(u), rng.random() if rng else u[0]))
    for unit in wc_units:
        free_acc = [t for t in acc_tables if state.free(t) >= len(unit)]
        if not free_acc:
            continue  # placed with the family below; check_rules reports the break
        t = min(
            free_acc,
            key=lambda t: (
                -state.free(t),
                _cost(state, unit, t) + (rng.random() * 1e-6 if rng else 0),
                t,
            ),
        )
        for i in unit:
            state.move(i, t)
            waiting[P.fam[i]].remove(i)
    waiting = {f: m for f, m in waiting.items() if m}

    def family_key(f: int) -> tuple:
        members = waiting[f]
        tie = rng.random() if rng else f
        return (not any(P.wc[i] for i in members), -len(members), tie)

    for f in sorted(waiting, key=family_key):
        place_family(state, waiting[f], tables, rng, allow_overflow)
    # Rebuild from scratch: drops float drift from the tried-and-undone moves.
    return State(P, state.assign, state.move_cost)

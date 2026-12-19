"""Simulated annealing (LANE_B_SOLVER.md 7.2).

At most `max_steps` steps or `time_limit` seconds, whichever comes first. Each step
either moves one non-locked guest to a random table with a free seat, or swaps two
non-locked guests at different tables. A step is kept if it lowers the score, or with
probability exp(-delta / T). T = T_START * (T_END / T_START) ** p, p = progress by steps
or time. The best state seen is returned. Determinism: with a fixed seed the plan only
repeats if the step limit ends the run; 20,000 steps take about 0.15 s, far under 8 s.

Temperatures: the guide proposed 50 -> 0.5 "tune if needed". Measured on the sample
(18 Dec), 50 accepts family splits so freely that 20,000 steps end worse than the greedy
start; 1 -> 0.02 gave the lowest soft score on all 3 halls.
"""

from __future__ import annotations

import math
import random
import time

from .score import HARD, State

T_START = 1.0
T_END = 0.02


def anneal(
    st: State,
    rng: random.Random,
    max_steps: int = 20000,
    time_limit: float = 8.0,
    movable: list[int] | None = None,
    max_moved: int | None = None,
) -> tuple[list[int], int]:
    """Improve `st` in place; returns (best assignment, steps run).

    `max_moved` (late RSVP) rejects any step that leaves more existing guests away from
    their previous table than allowed.
    """
    P = st.P
    if movable is None:
        movable = [i for i in range(len(P.guests)) if not P.locked[i]]
    best = list(st.assign)
    best_total = st.total
    m = len(movable)
    if m == 0 or P.T == 0 or max_steps <= 0:
        return best, 0

    cap, count, assign = P.cap, st.count, st.assign
    n_tables = P.T
    ratio = T_END / T_START
    start = time.perf_counter()
    steps = 0
    while steps < max_steps:
        elapsed = time.perf_counter() - start
        if elapsed >= time_limit:
            break
        p = max(steps / max_steps, elapsed / time_limit if time_limit > 0 else 1.0)
        temp = T_START * ratio**p
        steps += 1

        i = movable[rng.randrange(m)]
        a = assign[i]
        if rng.random() < 0.5:
            b = rng.randrange(n_tables)
            tries = 0
            while (b == a or count[b] >= cap[b]) and tries < 8:
                b = rng.randrange(n_tables)
                tries += 1
            if b == a or count[b] >= cap[b]:
                continue
            dh, ds = st.move(i, b)
            delta = HARD * dh + ds
            ok = delta <= 0 or (delta / temp < 50 and rng.random() < math.exp(-delta / temp))
            if ok and max_moved is not None and st.moved > max_moved:
                ok = False
            if not ok:
                st.move(i, a)
                continue
        else:
            j = movable[rng.randrange(m)]
            b = assign[j]
            if b == a:
                continue
            dh1, ds1 = st.move(i, b)
            dh2, ds2 = st.move(j, a)
            delta = HARD * (dh1 + dh2) + ds1 + ds2
            ok = delta <= 0 or (delta / temp < 50 and rng.random() < math.exp(-delta / temp))
            if ok and max_moved is not None and st.moved > max_moved:
                ok = False
            if not ok:
                st.move(j, b)
                st.move(i, a)
                continue
        if st.total < best_total - 1e-9:
            best_total = st.total
            best = list(assign)
    return best, steps

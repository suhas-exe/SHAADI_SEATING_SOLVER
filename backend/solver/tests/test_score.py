"""UT-RULE-*, UT-WARM-*, UT-SCORE-01 (LANE_B_SOLVER.md section 11.2).

Tiny hall: T1 (4 seats, accessible, warmth 1.0, left/bride half),
           T2 (4 seats, not accessible, warmth 0.0, right/groom half).
Tiny guests: MEHTA (bride) G1 elderly, G2 adult, G3 child; RAO (groom) G4 adult
wheelchair, G5 adult, G6 adult. G2 and G5 are kept apart.
"""

import json
import random

import pytest

from solver import hall as hall_mod
from solver.hall import load_hall
from solver.score import Problem, State, full_score

from .conftest import FIXTURES, HALL_IDS, HALLS


def score_of(guests, hall, assignments, prev=None, move_cost=False):
    P = Problem(guests, hall, prev=prev)
    assign = P.index_assignments(assignments)
    ref = full_score(P, assign, move_cost)
    inc = State(P, assign, move_cost)
    assert (inc.hard, round(inc.soft, 6)) == (ref.hard, round(ref.soft, 6))
    return ref


# A baseline with 0 hard breaks: MEHTA + G4 at T1 (accessible), G5 + G6 at T2.
BASE = {"G1": "T1", "G2": "T1", "G3": "T1", "G4": "T1", "G5": "T2", "G6": "T2"}


def with_(**moves):
    return BASE | moves


def test_baseline(tiny_guests, tiny_hall):
    s = score_of(tiny_guests, tiny_hall, BASE)
    # G4 (groom) sits on the bride half: 2; RAO split over 2 tables: 10.
    assert (s.hard, s.soft) == (0, 12.0)


def test_ut_rule_01_capacity(tiny_guests, tiny_hall):
    five = with_(G6="T1")  # 5 at T1 (4 seats); also G4..G6 family moves
    s = score_of(tiny_guests, tiny_hall, five)
    assert s.hard == 1 and s.total - s.soft == 1000
    assert score_of(tiny_guests, tiny_hall, BASE).hard == 0


def test_ut_rule_02_keep_apart_counted_once(tiny_guests, tiny_hall):
    a = {"G1": "T2", "G3": "T2", "G4": "T1", "G2": "T1", "G5": "T1", "G6": "T2"}
    s = score_of(tiny_guests, tiny_hall, a)
    assert s.hard == 1
    assert score_of(tiny_guests, tiny_hall, BASE).hard == 0


def test_ut_rule_03_wheelchair(tiny_guests, tiny_hall):
    assert score_of(tiny_guests, tiny_hall, with_(G4="T2")).hard == 1
    assert score_of(tiny_guests, tiny_hall, BASE).hard == 0


def test_ut_rule_04_child_needs_family_adult(tiny_guests, tiny_hall):
    # G3 at T2, G1/G2 at T1 -> 1 break
    assert score_of(tiny_guests, tiny_hall, with_(G3="T2")).hard == 1
    assert score_of(tiny_guests, tiny_hall, BASE).hard == 0
    # G3 with only G1 (elderly) -> counts as an adult (OQ-13)
    # (G2 moves to T2, so G5 swaps to T1 to keep the G2/G5 keep-apart satisfied)
    only_dadi = with_(G2="T2", G5="T1")
    assert score_of(tiny_guests, tiny_hall, only_dadi).hard == 0


def test_ut_rule_05_family_split(tiny_guests, tiny_hall):
    split = score_of(tiny_guests, tiny_hall, with_(G2="T2"))  # MEHTA 2/1
    together = score_of(tiny_guests, tiny_hall, BASE)
    # G2 on the groom half also costs 2 (side); the family split itself is 10.
    assert split.soft - together.soft == pytest.approx(10 + 2)


def test_ut_rule_06_elderly_warmth(tiny_guests, tiny_hall):
    cold = score_of(tiny_guests, tiny_hall, with_(G1="T2"))
    warm = score_of(tiny_guests, tiny_hall, BASE)
    # G1 at T2: 20 * (1 - 0) = 20, plus split 10 and wrong half 2.
    assert cold.soft - warm.soft == pytest.approx(20 + 10 + 2)
    assert tiny_hall.warmth["T1"] == 1.0 and tiny_hall.warmth["T2"] == 0.0


def test_ut_rule_07_wrong_half(tiny_guests, tiny_hall):
    # G2 (bride) at T2 (right half) costs 2; at T1 (left half) 0.
    P = Problem(tiny_guests, tiny_hall)
    g2 = P.gidx["G2"]
    assert P.base[g2][P.tidx["T2"]] == 2.0 and P.base[g2][P.tidx["T1"]] == 0.0
    # Whole-plan check: G6 (groom) to T1 adds exactly the side cost and removes nothing else
    # (RAO stays split over 2 tables, T1 goes to 5 but that is hard, not soft).
    a = score_of(tiny_guests, tiny_hall, BASE)
    b = score_of(tiny_guests, tiny_hall, with_(G6="T1"))
    assert b.soft - a.soft == pytest.approx(2.0)


def test_ut_rule_08_move_cost_and_cap(tiny_guests, tiny_hall):
    prev = BASE
    moved = with_(G5="T1", G6="T1")  # 2 existing guests moved... T1 over capacity is fine here
    P = Problem(tiny_guests, tiny_hall, prev=prev)
    a = P.index_assignments(moved)
    s_moved = full_score(P, a, move_cost=True)
    s_plain = full_score(P, a, move_cost=False)
    assert s_moved.soft - s_plain.soft == pytest.approx(30)
    st = State(P, a, move_cost=True)
    assert st.moved == 2


def test_ut_warm_01_real_halls_in_range():
    for hid in HALL_IDS:
        h = load_hall(HALLS / f"{hid}.json")
        assert all(0.0 <= w <= 1.0 for w in h.warmth.values())
        assert min(h.warmth.values()) == 0.0 and max(h.warmth.values()) == 1.0


def test_ut_warm_01_equal_raw_and_missing_features():
    d = json.loads((HALLS / "lawn_tent.json").read_text(encoding="utf-8"))
    d["features"] = [f for f in d["features"] if f["type"] not in ("heater", "door")]
    h = load_hall(d)
    assert set(h.warmth.values()) == {0.5}
    d["features"].append({"type": "heater", "x": 100, "y": 100})
    h = load_hall(d)  # heater only, no door
    assert max(h.warmth.values()) == 1.0


def test_ut_warm_02_computed_once_per_load(tiny_guests):
    from solver import api

    before = hall_mod.WARMTH_CALLS
    h = api.load_hall(FIXTURES / "tiny_hall.json")
    api.solve(tiny_guests, h, max_steps=200)
    assert hall_mod.WARMTH_CALLS - before == 1


def test_ut_score_01_incremental_equals_full(sample_guests, lawn_tent):
    P = Problem(sample_guests, lawn_tent)
    rng = random.Random(7)
    assign = [rng.randrange(P.T) for _ in P.guests]
    st = State(P, assign)
    n = len(P.guests)
    for step in range(1000):
        if rng.random() < 0.5:
            st.move(rng.randrange(n), rng.randrange(P.T + 1))  # includes limbo
        else:
            i, j = rng.randrange(n), rng.randrange(n)
            ti, tj = st.assign[i], st.assign[j]
            st.move(i, tj)
            st.move(j, ti)
        ref = full_score(P, st.assign)
        assert st.hard == ref.hard, step
        assert st.soft == pytest.approx(ref.soft, abs=1e-6), step
        assert st.score().families_together == ref.families_together, step


def test_ut_score_01_with_move_cost(sample_guests, lawn_tent):
    rng = random.Random(3)
    P0 = Problem(sample_guests, lawn_tent)
    prev = P0.to_assignments([rng.randrange(P0.T) for _ in P0.guests])
    P = Problem(sample_guests, lawn_tent, prev=prev)
    st = State(P, P.index_assignments(prev), move_cost=True)
    for _ in range(500):
        st.move(rng.randrange(len(P.guests)), rng.randrange(P.T))
        ref = full_score(P, st.assign, move_cost=True)
        assert st.hard == ref.hard and st.soft == pytest.approx(ref.soft, abs=1e-6)
        assert st.moved == sum(
            1 for i, t in enumerate(st.assign) if P.prev[i] >= 0 and t != P.prev[i]
        )

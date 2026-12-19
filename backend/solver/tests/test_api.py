"""ST-SOLVE-*, ST-LOCK-*, ST-RSVP-*, ST-EXPL-*, UT-IMP-08 and check_move (section 11.3)."""

import json
import os
import random
import re
import subprocess
import sys
import time
from pathlib import Path

import pytest

from solver import api
from solver import greedy as greedy_mod
from solver.anneal import anneal
from solver.score import Problem, full_score

from .conftest import HALL_IDS, HALLS, REPO

BACKEND = REPO / "backend"
LATE = json.loads((REPO / "data" / "late_family_sharma.json").read_text(encoding="utf-8"))


# --------------------------------------------------------------------------- helpers


def guests_from(rows):
    guests, _, errors = api.parse_guests(rows)
    assert errors == []
    return guests


def g(gid, family, age="adult", side="bride", wc="no", apart="", rsvp="yes", name=None):
    return {
        "guest_id": gid,
        "name": name or f"Guest {gid}",
        "family_group": family,
        "side": side,
        "age_group": age,
        "wheelchair": wc,
        "keep_apart_with": apart,
        "rsvp": rsvp,
    }


def grid_hall(n_tables, seats=8, accessible=()):
    return api.load_hall(
        {
            "id": "grid",
            "name": "Grid",
            "width": 100 * (n_tables + 1),
            "height": 200,
            "features": [
                {"type": "heater", "x": 50, "y": 100},
                {"type": "door", "x": 100 * n_tables + 50, "y": 190},
                {"type": "exit", "x": 5, "y": 100},
                {"type": "stage", "x": 50, "y": 5},
            ],
            "tables": [
                {
                    "id": f"T{i + 1}",
                    "x": 100 * (i + 1),
                    "y": 100,
                    "seats": seats,
                    "accessible": f"T{i + 1}" in accessible,
                }
                for i in range(n_tables)
            ],
        }
    )


def check_plan(guests, hall, plan):
    """Every seated guest seated once, capacity respected, score = rescore."""
    seated = {x.guest_id for x in guests if x.seated}
    assert set(plan["assignments"]) == seated
    counts = {}
    for tid in plan["assignments"].values():
        counts[tid] = counts.get(tid, 0) + 1
    assert all(counts[t.id] <= t.seats for t in hall.tables if t.id in counts)
    assert api.score_plan(guests, hall, plan)["score"] == plan["score"]


def late_family(sample):
    guests = guests_from(api.guests_to_rows(sample) + LATE["guests"])
    return guests, guests[len(sample) :]


@pytest.fixture(scope="module")
def lawn_plan(sample_guests, lawn_tent):
    return api.solve(sample_guests, lawn_tent)


# --------------------------------------------------------------------------- solve


@pytest.mark.slow
@pytest.mark.parametrize("hall_id", HALL_IDS)
def test_st_solve_01_sample_on_each_hall(sample_guests, hall_id):
    hall = api.load_hall(HALLS / f"{hall_id}.json")
    start = time.perf_counter()
    plan = api.solve(sample_guests, hall)
    assert time.perf_counter() - start < 10
    assert plan["score"]["hardBreaks"] == 0 and plan["conflicts"] == []
    check_plan(sample_guests, hall, plan)


@pytest.mark.slow
def test_st_solve_02_same_plan_in_two_processes():
    cmd = [
        sys.executable,
        "-m",
        "solver",
        str(REPO / "data" / "sample_wedding.csv"),
        str(HALLS / "lawn_tent.json"),
        "--json",
    ]
    env = {**os.environ, "PYTHONPATH": str(BACKEND)}
    runs = [json.loads(subprocess.check_output(cmd, env=env, cwd=BACKEND)) for _ in range(2)]
    assert runs[0]["assignments"] == runs[1]["assignments"]
    assert runs[0]["score"] == runs[1]["score"]


@pytest.mark.slow
def test_st_solve_02_step_limit_binds_first(sample_guests, lawn_tent):
    P = Problem(sample_guests, lawn_tent)
    st = greedy_mod.greedy(P)
    start = time.perf_counter()
    _, steps = anneal(st, random.Random(42), 20000, 8.0)
    assert steps == 20000 and time.perf_counter() - start <= 4.0


def test_st_solve_03_step_and_time_limits(sample_guests, lawn_tent):
    P = Problem(sample_guests, lawn_tent)
    _, steps = anneal(greedy_mod.greedy(P), random.Random(42), 100, 0.5)
    assert steps == 100
    start = time.perf_counter()
    plan = api.solve(sample_guests, lawn_tent, max_steps=100, time_limit=0.5)
    assert time.perf_counter() - start < 0.6
    check_plan(sample_guests, lawn_tent, plan)


@pytest.mark.parametrize("hall_id", HALL_IDS)
def test_st_solve_04_greedy_only(sample_guests, hall_id):
    hall = api.load_hall(HALLS / f"{hall_id}.json")
    P = Problem(sample_guests, hall)
    st = greedy_mod.greedy(P)
    s = full_score(P, st.assign)
    assert s.hard == 0
    wc = [i for i in range(len(P.guests)) if P.wc[i]]
    assert len(wc) == 12 and all(P.acc[st.assign[i]] for i in wc)
    assert all(st.count[t] <= P.cap[t] for t in range(P.T))


def test_st_solve_05_restarts_then_best_with_conflicts(monkeypatch):
    # One table: a keep-apart pair can't be separated (precheck doesn't cover this).
    hall = grid_hall(1)
    guests = guests_from([g("A", "X", apart="B"), g("B", "Y")])
    calls = []
    real = greedy_mod.greedy

    def counting(*args, **kwargs):
        calls.append(1)
        return real(*args, **kwargs)

    monkeypatch.setattr(api, "greedy", counting)
    plan = api.solve(guests, hall, max_steps=50)
    assert len(calls) == 3
    assert plan["score"]["hardBreaks"] == 1
    assert [c["rule"] for c in plan["conflicts"]] == ["keep_apart"]
    assert plan["conflicts"][0]["suggestedFix"]


def test_st_solve_06_upfront_infeasible_cases():
    hall = grid_hall(2, seats=4, accessible=("T1",))
    cases = {
        "too many guests": [g(f"G{i}", f"F{i}") for i in range(9)],
        "too many wheelchairs": [g(f"G{i}", f"F{i}", wc="yes") for i in range(5)],
        "child apart from only adult": [
            g("A", "VERMA_1", name="Raju Verma", apart="K"),
            g("K", "VERMA_1", age="child", name="Aarav Verma"),
        ],
        "child without adult": [g("K", "KAPOOR_3", age="child")],
    }
    for name, rows in cases.items():
        guests = guests_from(rows)
        plan = api.solve(guests, hall)
        assert plan["assignments"] == {}, name
        assert plan["conflicts"] and all(c["suggestedFix"] for c in plan["conflicts"]), name
        assert all(c["rule"] == "infeasible_input" for c in plan["conflicts"]), name
        assert api.precheck(guests, hall) == plan["conflicts"]
    msgs = [
        c["message"] for c in api.precheck(guests_from(cases["child apart from only adult"]), hall)
    ]
    assert msgs == [
        "Aarav Verma must sit with an adult of the Verma family but must be kept apart "
        "from Raju Verma, the only adult."
    ]
    fix = api.precheck(guests_from(cases["too many wheelchairs"]), hall)[0]["suggestedFix"]
    assert fix == "Mark T2 as accessible."


def test_ut_imp_08_more_guests_than_seats():
    hall = grid_hall(40, seats=10)
    guests = guests_from([g(f"G{i}", f"F{i // 5}") for i in range(420)])
    c = api.precheck(guests, hall)
    assert len(c) == 1
    assert (
        f"{c[0]['message']} {c[0]['suggestedFix']}" == "420 guests, 400 seats. Add 2 tables of 10."
    )


def test_st_solve_07_hard_breaks_always_explained():
    rng = random.Random(1)
    for case in range(50):
        n_tables = rng.randint(1, 3)
        hall = grid_hall(n_tables, seats=rng.randint(2, 4), accessible=("T1",))
        rows = []
        for i in range(rng.randint(2, 10)):
            fam = f"F{rng.randint(0, 3)}"
            rows.append(
                g(
                    f"G{i}",
                    fam,
                    age=rng.choice(["adult", "adult", "child", "elderly"]),
                    wc=rng.choice(["no"] * 5 + ["yes"]),
                )
            )
        ids = [r["guest_id"] for r in rows]
        for _ in range(rng.randint(0, 3)):
            a, b = rng.sample(ids, 2)
            rows[ids.index(a)]["keep_apart_with"] = b
        guests = guests_from(rows)
        plan = api.solve(guests, hall, max_steps=300)
        if plan["score"]["hardBreaks"] > 0:
            assert plan["conflicts"], case
        else:
            assert plan["conflicts"] == [], case


def test_st_solve_08_cli():
    out = subprocess.run(
        [
            sys.executable,
            "-m",
            "solver",
            str(REPO / "data" / "sample_wedding.csv"),
            str(HALLS / "lawn_tent.json"),
            "--max-steps",
            "2000",
        ],
        env={**os.environ, "PYTHONPATH": str(BACKEND)},
        cwd=BACKEND,
        capture_output=True,
        text=True,
    )
    assert out.returncode == 0, out.stderr
    for word in ("hard breaks:", "time:", "soft score:"):
        assert word in out.stdout


def test_sample_is_feasible(sample_guests, lawn_tent):
    assert api.precheck(sample_guests, lawn_tent) == []


# --------------------------------------------------------------------------- locks


def _lockable(guests, n):
    return [x.guest_id for x in guests if x.seated and x.age_group == "adult"
            and not x.wheelchair and not x.keep_apart][:n]  # fmt: skip


@pytest.mark.slow
def test_st_lock_01_locked_guests_keep_their_tables(sample_guests, lawn_tent):
    ids = _lockable(sample_guests, 10)
    locked = {gid: f"T{i + 1}" for i, gid in enumerate(ids)}
    plan = api.solve(sample_guests, lawn_tent, locked=locked)
    assert all(plan["assignments"][gid] == tid for gid, tid in locked.items())
    assert plan["locked"] == sorted(ids)
    assert plan["score"]["hardBreaks"] == 0


@pytest.mark.slow
def test_st_lock_02_locked_guests_never_move_in_rsvp(sample_guests, lawn_tent, lawn_plan):
    guests, new = late_family(sample_guests)
    # Pin everyone at the accessible tables: the wheelchair user must still fit somehow.
    acc = {t.id for t in lawn_tent.tables if t.accessible}
    pinned = [gid for gid, t in lawn_plan["assignments"].items() if t in acc]
    prev = {**lawn_plan, "locked": pinned}
    out = api.rsvp(guests, lawn_tent, prev, new)
    assert not set(out["moved"]) & set(pinned)
    assert all(out["assignments"][gid] == lawn_plan["assignments"][gid] for gid in pinned)
    if not out["conflicts"]:
        assert out["score"]["hardBreaks"] == 0


# --------------------------------------------------------------------------- RSVP


def test_st_rsvp_01_free_table_no_moves():
    hall = grid_hall(3)
    existing = guests_from([g(f"E{i}", "OLD") for i in range(8)])
    prev = api.solve(existing, hall)
    rows = api.guests_to_rows(existing) + [
        g(f"N{i}", "NEW", age="child" if i > 3 else "adult") for i in range(6)
    ]
    guests = guests_from(rows)
    out = api.rsvp(guests, hall, prev, guests[8:])
    assert out["moved"] == [] and out["score"]["hardBreaks"] == 0
    assert len({out["assignments"][f"N{i}"] for i in range(6)}) == 1


def _crowded():
    """3 tables of 8 with 6 solo guests each (2 free per table); a late family of one
    adult and 5 children must sit together, so 4 guests have to move."""
    hall = grid_hall(3)
    existing = guests_from([g(f"E{i}", "") for i in range(18)])
    assign = {f"E{i}": f"T{i // 6 + 1}" for i in range(18)}
    prev = {"assignments": assign, "locked": [], "score": {}}
    prev["score"] = api.score_plan(existing, hall, prev)["score"]
    rows = (
        api.guests_to_rows(existing)
        + [g("N0", "NEW")]
        + [g(f"N{i}", "NEW", age="child") for i in range(1, 6)]
    )
    guests = guests_from(rows)
    return hall, guests, guests[18:], prev


def test_st_rsvp_02_minimal_moves():
    hall, guests, new, prev = _crowded()
    out = api.rsvp(guests, hall, prev, new)
    assert out["conflicts"] == [] and out["score"]["hardBreaks"] == 0
    changed = sorted(gid for gid, t in prev["assignments"].items() if out["assignments"][gid] != t)
    assert out["moved"] == changed and len(changed) == 4
    assert len({out["assignments"][x.guest_id] for x in new}) == 1
    assert api.score_plan(guests, hall, out, prev_plan=prev)["score"] == out["score"]


def test_ut_rule_08_move_cap_rejects():
    hall, guests, new, prev = _crowded()
    out = api.rsvp(guests, hall, prev, new, max_moves=3)  # needs 4
    assert out["assignments"] == prev["assignments"] and out["moved"] == []
    assert [c["rule"] for c in out["conflicts"]] == ["rsvp_move_cap"]


def test_st_rsvp_03_family_of_12_full_hall():
    hall = grid_hall(3)
    existing = guests_from([g(f"E{i}", f"F{i // 4}") for i in range(22)])
    prev = api.solve(existing, hall)
    rows = api.guests_to_rows(existing) + [g(f"N{i}", "SHARMA_9") for i in range(12)]
    guests = guests_from(rows)
    out = api.rsvp(guests, hall, prev, guests[22:])
    assert out["assignments"] == prev["assignments"] and out["moved"] == []
    assert out["score"] == prev["score"]
    (c,) = out["conflicts"]
    assert c["rule"] == "rsvp_move_cap" and c["suggestedFix"] == "Add 1 table of 10."
    assert c["message"] == "The Sharma family can't be seated without moving more than 5 guests."


@pytest.mark.slow
def test_st_rsvp_04_demo_case(sample_guests, lawn_tent, lawn_plan):
    guests, new = late_family(sample_guests)
    out = api.rsvp(guests, lawn_tent, lawn_plan, new)
    assert 1 <= len(out["moved"]) <= 5
    assert out["score"]["hardBreaks"] == 0 and out["conflicts"] == []
    assert all(x.guest_id in out["assignments"] for x in new)
    changed = sorted(
        gid for gid, t in lawn_plan["assignments"].items() if out["assignments"][gid] != t
    )
    assert out["moved"] == changed
    assert api.score_plan(guests, lawn_tent, out, prev_plan=lawn_plan)["score"] == out["score"]
    for gid in out["moved"]:
        reasons = api.explain(guests, lawn_tent, out, gid, prev_plan=lawn_plan)["reasons"]
        assert "Moved from" in " ".join(reasons) and "Sharma family" in " ".join(reasons)


def test_rsvp_together_beats_a_free_seat_split():
    """3 tables of 8, 6 solo guests at each: a late family of 3 could take free seats
    at two tables with no moves, but one move seats them together (B-12)."""
    hall = grid_hall(3)
    existing = guests_from([g(f"E{i}", "") for i in range(18)])
    prev = {"assignments": {f"E{i}": f"T{i // 6 + 1}" for i in range(18)}, "locked": []}
    prev["score"] = api.score_plan(existing, hall, prev)["score"]
    guests = guests_from(api.guests_to_rows(existing) + [g(f"N{i}", "NEW") for i in range(3)])
    out = api.rsvp(guests, hall, prev, guests[18:])
    assert out["score"]["hardBreaks"] == 0 and out["conflicts"] == []
    assert len(out["moved"]) == 1
    assert len({out["assignments"][f"N{i}"] for i in range(3)}) == 1


def test_rsvp_wheelchair_user_not_left_alone_when_accessible_tables_are_full():
    """The only accessible table is full: freeing 6 seats there breaks the 5-move cap,
    so the family splits over 2 tables, with a relative beside the wheelchair user."""
    hall = grid_hall(3, accessible=("T1",))
    existing = guests_from([g(f"E{i}", "") for i in range(12)])
    tables = ["T1"] * 8 + ["T2"] * 2 + ["T3"] * 2
    prev = {"assignments": {f"E{i}": t for i, t in enumerate(tables)}, "locked": []}
    prev["score"] = api.score_plan(existing, hall, prev)["score"]
    family = [g("W", "SHARMA_9", age="elderly", wc="yes")]
    family += [g(f"A{i}", "SHARMA_9") for i in range(3)]
    family += [g(f"C{i}", "SHARMA_9", age="child") for i in range(2)]
    guests = guests_from(api.guests_to_rows(existing) + family)
    out = api.rsvp(guests, hall, prev, guests[12:])
    assert out["score"]["hardBreaks"] == 0 and out["conflicts"] == []
    assert 1 <= len(out["moved"]) <= 5
    seats = {x.guest_id: out["assignments"][x.guest_id] for x in guests[12:]}
    assert seats["W"] == "T1" and len(set(seats.values())) == 2
    assert all(list(seats.values()).count(t) >= 2 for t in seats.values())


@pytest.mark.slow
@pytest.mark.parametrize("hall_id", HALL_IDS)
def test_rsvp_demo_family_split_at_most_once_nobody_alone(sample_guests, hall_id):
    hall = api.load_hall(HALLS / f"{hall_id}.json")
    plan = api.solve(sample_guests, hall)
    guests, new = late_family(sample_guests)
    out = api.rsvp(guests, hall, plan, new)
    assert out["score"]["hardBreaks"] == 0 and len(out["moved"]) <= 5
    seats = [out["assignments"][x.guest_id] for x in new]
    assert len(set(seats)) <= 2
    assert all(seats.count(t) >= 2 for t in seats)


# --------------------------------------------------------------------------- explain


@pytest.mark.slow
def test_st_expl_01_every_seated_guest(sample_guests, lawn_tent, lawn_plan):
    by_id = {x.guest_id: x for x in sample_guests}
    a = lawn_plan["assignments"]
    for gid in a:
        x = by_id[gid]
        out = api.explain(sample_guests, lawn_tent, lawn_plan, gid)
        r = out["reasons"]
        text = " | ".join(r)
        assert out["tableId"] == a[gid] and len(r) >= 2, gid
        if x.is_elderly:
            assert "warmth" in text, gid
        if x.keep_apart:
            assert (
                "tables away from" in text
                or "table away from" in text
                or ("different table" in text)
            ), gid
        others = [o for o in a if o != gid and by_id[o].family_group == x.family_group]
        m = re.search(r"Sitting with (\d+) of (\d+) other", text)
        if m:
            assert int(m.group(2)) == len(others), gid
            assert int(m.group(1)) == sum(1 for o in others if a[o] == a[gid]), gid
        elif len(others) > 1:
            assert f"all {len(others)} other" in text, gid
    assert api.explain(sample_guests, lawn_tent, lawn_plan, "G001")["reasons"][1].startswith(
        ("Warm zone", "Mild zone", "Cold zone")
    )


def test_st_expl_02_broken_plan_names_rule_and_guest(sample_guests, lawn_tent, lawn_plan):
    a = dict(lawn_plan["assignments"])
    a["G117"] = a["G002"]
    broken = {**lawn_plan, "assignments": a}
    r = api.explain(sample_guests, lawn_tent, broken, "G002")["reasons"]
    assert f"Breaks: keep apart with Mohan Verma (both at {a['G002']})" in r
    score = api.score_plan(sample_guests, lawn_tent, broken)
    assert score["score"]["hardBreaks"] >= 1
    assert any(c["rule"] == "keep_apart" for c in score["conflicts"])


def test_explain_not_seated(sample_guests, lawn_tent, lawn_plan):
    no = next(x.guest_id for x in sample_guests if not x.seated)
    assert api.explain(sample_guests, lawn_tent, lawn_plan, no) == {
        "guestId": no,
        "tableId": None,
        "reasons": ["Not seated (RSVP no)"],
    }


# --------------------------------------------------------------------------- check_move


def test_check_move_rules(tiny_guests, tiny_hall):
    plan = {"assignments": {"G1": "T1", "G2": "T1", "G3": "T1", "G4": "T1", "G5": "T2", "G6": "T2"}}
    assert api.check_move(tiny_guests, tiny_hall, plan, "G6", "T2") == []

    def rules(gid, t):
        return rules_for(tiny_guests, tiny_hall, plan, gid, t)

    assert rules("G6", "T1") == ["capacity"]
    assert rules("G4", "T2") == ["wheelchair"]
    assert rules("G5", "T1") == ["capacity", "keep_apart"]
    assert rules("G3", "T2") == ["child_adult"]
    full = api.check_move(tiny_guests, tiny_hall, plan, "G6", "T1")[0]
    assert full["message"] == "T1 is full (4/4)."
    # Leaving a child behind: move G1 and G2 away from G3 one at a time.
    plan2 = {"assignments": {"G1": "T2", "G2": "T1", "G3": "T1", "G4": "T1", "G5": "T2"}}
    assert rules_for(tiny_guests, tiny_hall, plan2, "G2", "T2") == ["keep_apart", "child_adult"]


def rules_for(guests, hall, plan, gid, t):
    return [c["rule"] for c in api.check_move(guests, hall, plan, gid, t)]


def test_solve_output_shape(tiny_guests, tiny_hall):
    plan = api.solve(tiny_guests, tiny_hall, max_steps=500)
    assert set(plan) == {"assignments", "locked", "score", "moved", "conflicts"}
    assert set(plan["score"]) == {"hardBreaks", "soft", "familiesTogether"}
    assert plan["score"]["hardBreaks"] == 0
    json.dumps(plan)  # JSON-serialisable for DynamoDB/Step Functions


def test_no_aws_or_env_in_solver():
    src = "\n".join(p.read_text(encoding="utf-8") for p in (BACKEND / "solver").glob("*.py"))
    assert "boto3" not in src and "os.environ" not in src and "getenv" not in src
    assert Path(api.__file__).parent.name == "solver"

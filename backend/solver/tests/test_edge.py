"""Edge cases (B-10): odd inputs the handlers may pass on."""

import pytest

from solver import api

from .test_api import g, grid_hall, guests_from


def test_empty_guest_list():
    plan = api.solve([], grid_hall(2))
    assert plan["assignments"] == {} and plan["score"]["hardBreaks"] == 0
    assert plan["conflicts"] == []


def test_everyone_said_no():
    guests = guests_from([g("A", "F", rsvp="no"), g("B", "F", rsvp="no")])
    plan = api.solve(guests, grid_hall(1))
    assert plan["assignments"] == {} and plan["score"]["hardBreaks"] == 0


def test_keep_apart_with_a_guest_who_said_no_is_ignored():
    guests = guests_from([g("A", "X", apart="B"), g("B", "Y", rsvp="no")])
    plan = api.solve(guests, grid_hall(1), max_steps=100)
    assert plan["assignments"] == {"A": "T1"} and plan["score"]["hardBreaks"] == 0


def test_lock_to_unknown_table_or_unseated_guest_is_ignored():
    guests = guests_from([g("A", "X"), g("B", "Y", rsvp="no")])
    plan = api.solve(guests, grid_hall(2), locked={"A": "T99", "B": "T1", "ZZZ": "T1"})
    assert plan["locked"] == [] and set(plan["assignments"]) == {"A"}


def test_conflicting_locks_are_kept_and_reported():
    guests = guests_from([g("A", "X", apart="B"), g("B", "Y"), g("C", "Z")])
    plan = api.solve(guests, grid_hall(2), locked={"A": "T1", "B": "T1"}, max_steps=200)
    assert plan["assignments"]["A"] == plan["assignments"]["B"] == "T1"
    assert plan["locked"] == ["A", "B"]
    assert plan["score"]["hardBreaks"] == 1
    assert [c["rule"] for c in plan["conflicts"]] == ["keep_apart"]


def test_single_table_hall_and_tiny_spacing():
    guests = guests_from([g(f"G{i}", "F") for i in range(5)])
    hall = grid_hall(1)
    plan = api.solve(guests, hall, max_steps=100)
    assert set(plan["assignments"].values()) == {"T1"}
    r = api.explain(guests, hall, plan, "G0")["reasons"]
    assert r[0] == "Table T1 (8 seats, 5 taken)"


def test_unicode_names_survive():
    guests = guests_from([g("A", "Z", name="Zoë Kapoor"), g("B", "Z", name="Ananyā Rāo")])
    hall = grid_hall(1)
    plan = api.solve(guests, hall, max_steps=50)
    assert api.explain(guests, hall, plan, "A")["guestId"] == "A"
    assert api.guests_to_rows(guests)[1]["name"] == "Ananyā Rāo"


def test_explain_unknown_guest_raises():
    guests = guests_from([g("A", "F")])
    hall = grid_hall(1)
    plan = api.solve(guests, hall, max_steps=10)
    with pytest.raises(KeyError):
        api.explain(guests, hall, plan, "NOPE")


def test_check_move_unknown_table():
    guests = guests_from([g("A", "F")])
    hall = grid_hall(1)
    plan = {"assignments": {"A": "T1"}}
    (c,) = api.check_move(guests, hall, plan, "A", "T9")
    assert c["rule"] == "capacity" and c["message"] == "There is no table T9."


def test_score_plan_ignores_unknown_guests_and_counts_missing_ones():
    guests = guests_from([g("A", "F"), g("B", "F")])
    hall = grid_hall(1)
    out = api.score_plan(guests, hall, {"assignments": {"A": "T1", "GHOST": "T1"}})
    assert out["score"]["hardBreaks"] == 1  # B has no seat
    (c,) = out["conflicts"]
    assert c["rule"] == "capacity" and c["message"] == "Guest B has no seat."
    assert c["suggestedFix"] == "Move Guest B to T1 (free seat, no clash)."


def test_rsvp_two_late_families_at_once():
    hall = grid_hall(3)
    existing = guests_from([g(f"E{i}", "OLD") for i in range(8)])
    prev = api.solve(existing, hall, max_steps=200)
    rows = api.guests_to_rows(existing)
    rows += [g(f"A{i}", "NEW_A", age="child" if i == 2 else "adult") for i in range(3)]
    rows += [g(f"B{i}", "NEW_B", side="groom") for i in range(4)]
    guests = guests_from(rows)
    out = api.rsvp(guests, hall, prev, guests[8:])
    assert out["score"]["hardBreaks"] == 0 and out["moved"] == []
    assert all(x.guest_id in out["assignments"] for x in guests[8:])


def test_rsvp_guest_who_changed_to_yes_is_seated_too():
    hall = grid_hall(2)
    existing = guests_from([g("A", "F"), g("B", "F", rsvp="no")])
    prev = api.solve(existing, hall, max_steps=50)
    now = guests_from([g("A", "F"), g("B", "F"), g("N", "NEW")])  # B now coming
    out = api.rsvp(now, hall, prev, now[2:])
    assert {"A", "B", "N"} <= set(out["assignments"]) and out["moved"] == []


def test_rsvp_with_hall_as_dict_and_json_roundtrip():
    import json

    hall_dict = {
        "id": "h",
        "name": "h",
        "width": 300,
        "height": 100,
        "features": [{"type": "exit", "x": 5, "y": 50}],
        "tables": [{"id": "T1", "x": 100, "y": 50, "seats": 4, "accessible": True}],
    }
    guests = guests_from([g("A", "F")])
    prev = json.loads(json.dumps(api.solve(guests, hall_dict, max_steps=10)))
    more = guests_from([g("A", "F"), g("N", "NEW", wc="yes")])
    out = api.rsvp(more, hall_dict, prev, more[1:])
    assert out["assignments"]["N"] == "T1" and out["score"]["hardBreaks"] == 0

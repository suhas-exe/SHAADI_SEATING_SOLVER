"""Lane A handler tests (HT-*) and the Step Functions flow (SF-*), DynamoDB/S3 via moto."""

import json

import boto3
import pytest

from handlers import (
    check_rules,
    common,
    create_wedding,
    explain,
    get_plan,
    get_wedding,
    lock,
    parse_rule,
    save_plan,
    seat,
    solve,
    validate,
)
from handlers.tests.conftest import call, guest, http

pytestmark = pytest.mark.usefixtures("aws")

AMPLIFY = "https://main.example.amplifyapp.com"


def new_wedding(guests=None, hall="lawn_tent"):
    body = {"hallId": hall, "guests": guests} if guests else {"hallId": hall, "sample": True}
    status, out, _ = call(create_wedding.handler, http(body))
    assert status == 200, out
    return out["weddingId"]


def run_state_machine(inp):
    """What the Express state machine does: each step's output is the next step's input."""
    step = validate.handler(inp)
    step = solve.handler(step)
    step = check_rules.handler(step)
    return save_plan.handler(step)


def small_family():
    return [
        guest("G1", "Asha Rao", "RAO"),
        guest("G2", "Vikram Rao", "RAO", side="groom", apart="G3"),
        guest("G3", "Mohan Iyer", "IYER", side="groom"),
        guest("G4", "Nani Iyer", "IYER", age="elderly", wheelchair="yes"),
        guest("G5", "Chotu Iyer", "IYER", age="child"),
    ]


# --------------------------------------------------------------------------- HT-01
def test_ht01_proxy_and_step_functions_events_parse():
    assert common.parse_event({"body": '{"weddingId": "w_1"}'}) == {"weddingId": "w_1"}
    assert common.parse_event({"body": None}) == {}
    assert common.parse_event({"weddingId": "w_1", "mode": "solve"})["mode"] == "solve"
    with pytest.raises(common.BadRequest):
        common.parse_event({"body": "{not json"})


# --------------------------------------------------------------------------- HT-02, HT-03
def test_ht02_ht03_float_score_saves_and_versions_increase():
    wid = new_wedding(small_family())
    body = {
        "assignments": {"G1": "T1"},
        "locked": [],
        "score": {"hardBreaks": 0, "soft": 142.5, "familiesTogether": 1},
        "moved": [],
        "conflicts": [],
    }
    v1 = common.save_plan(wid, body, "solve")
    v2 = common.save_plan(wid, body, "solve")
    assert (v1["version"], v2["version"]) == (1, 2)
    latest = common.latest_plan(wid)
    assert latest["version"] == 2 and latest["score"]["soft"] == 142.5
    assert list(latest)[:2] == ["weddingId", "version"]


# --------------------------------------------------------------------------- HT-04
def test_ht04_version_clash_retries_once_then_409(monkeypatch):
    wid = new_wedding(small_family())
    body = {"assignments": {}, "locked": [], "score": {}, "moved": [], "conflicts": []}
    common.save_plan(wid, body, "solve")  # v1 exists

    stale = iter([0, 1])  # first read is stale (clash on v1), the retry sees v1 -> writes v2
    monkeypatch.setattr(common, "_latest_version", lambda _w: next(stale))
    assert common.save_plan(wid, body, "solve")["version"] == 2

    monkeypatch.setattr(common, "_latest_version", lambda _w: 0)  # always stale
    with pytest.raises(common.VersionConflict) as e:
        common.save_plan(wid, body, "solve")
    assert e.value.status == 409


# --------------------------------------------------------------------------- HT-05, HT-06
def test_ht05_ht06_error_envelope_cors_and_generic_500(monkeypatch):
    status, out, headers = call(create_wedding.handler, http({"hallId": "garden", "sample": True}))
    assert status == 400 and out == {"error": "Unknown hall 'garden'"}
    assert headers["Access-Control-Allow-Origin"] == AMPLIFY

    _, _, headers = call(
        get_plan.handler, http(path={"weddingId": "w_nope"}, origin="https://evil.example")
    )
    assert headers["Access-Control-Allow-Origin"] == AMPLIFY  # never echoes a stranger

    def boom(_w):
        raise RuntimeError("secret internals")

    monkeypatch.setattr(common, "get_wedding", boom)
    status, out, headers = call(get_wedding.handler, http(path={"weddingId": "w_x"}))
    assert status == 500 and out == {"error": common.GENERIC_500}
    assert "Access-Control-Allow-Origin" in headers


def test_bad_rows_give_400_with_row_numbers():
    bad = [guest("X1", "", "F", side="B"), guest("X1", "Dup", "F")]
    status, out, _ = call(create_wedding.handler, http({"hallId": "lawn_tent", "guests": bad}))
    assert status == 400 and "rows have problems" in out["error"]
    assert {d["row"] for d in out["detail"]} == {2, 3}


# --------------------------------------------------------------------------- HT-08
def test_ht08_sample_wedding_stores_400_guests():
    wid = new_wedding()
    assert wid.startswith("w_") and len(wid) == 10
    status, out, _ = call(get_wedding.handler, http(path={"weddingId": wid}))
    assert status == 200 and out["hallId"] == "lawn_tent" and len(out["guests"]) == 400
    obj = boto3.client("s3").get_object(Bucket="shaadi-files", Key=f"uploads/{wid}.json")
    assert len(json.loads(obj["Body"].read())["guests"]) == 400


# --------------------------------------------------------------------------- SF-01, SF-02
def test_sf01_solve_flow_returns_full_plan_and_archives_csv():
    wid = new_wedding()
    plan = run_state_machine({"weddingId": wid})
    assert plan["version"] == 1 and plan["weddingId"] == wid
    assert set(plan) == {
        "weddingId",
        "version",
        "assignments",
        "locked",
        "score",
        "moved",
        "conflicts",
    }
    assert len(plan["assignments"]) == 394 and plan["score"]["hardBreaks"] == 0
    assert plan["moved"] == []
    key = f"exports/{wid}/v1.csv"
    assert boto3.client("s3").get_object(Bucket="shaadi-files", Key=key)["ContentLength"] > 0


def test_sf02_unknown_wedding_fails_with_plain_cause():
    with pytest.raises(common.NotFound, match="Wedding w_missing not found."):
        validate.handler({"weddingId": "w_missing"})


def test_infeasible_input_raises_with_fix():
    many = [guest(f"G{i}", f"Guest {i}", f"F{i // 8}") for i in range(500)]
    wid = new_wedding(many)
    with pytest.raises(
        common.InfeasibleInput, match=r"500 guests, 408 seats\. Add 10 tables of 10\."
    ):
        validate.handler({"weddingId": wid})


# --------------------------------------------------------------------------- RSVP
def test_rsvp_adds_family_and_saves_new_version():
    wid = new_wedding()
    run_state_machine({"weddingId": wid})
    family = json.loads(open(common.DATA_DIR / "late_family_sharma.json").read())["guests"]
    plan = run_state_machine({"weddingId": wid, "guests": family})
    assert plan["version"] == 2 and len(plan["moved"]) <= 5
    assert all(g["guest_id"] in plan["assignments"] for g in family)
    _, wedding, _ = call(get_wedding.handler, http(path={"weddingId": wid}))
    assert len(wedding["guests"]) == 406
    # A moved guest's explanation says where they came from and why.
    assert plan["moved"]
    for gid in plan["moved"]:
        status, out, _ = call(explain.handler, http(path={"weddingId": wid, "guestId": gid}))
        assert status == 200
        assert any(r.startswith("Moved from ") for r in out["reasons"]), out["reasons"]


def test_rsvp_before_solve_and_id_clash_rejected():
    wid = new_wedding(small_family())
    with pytest.raises(common.NotFound, match="No plan yet"):
        validate.handler({"weddingId": wid, "guests": [guest("N1", "New", "NEW")]})
    run_state_machine({"weddingId": wid})
    with pytest.raises(common.BadRequest, match="already used: G1"):
        validate.handler({"weddingId": wid, "guests": [guest("G1", "Again", "NEW")]})


# --------------------------------------------------------------------------- fallback
def test_direct_lambda_fallback_returns_plan_or_envelope():
    wid = new_wedding(small_family())
    status, plan, headers = call(solve.handler, http({"weddingId": wid}))
    assert status == 200 and plan["version"] == 1 and headers["Access-Control-Allow-Origin"]
    status, out, _ = call(solve.handler, http({"weddingId": "w_missing"}))
    assert status == 404 and out == {"error": "Wedding w_missing not found."}


# --------------------------------------------------------------------------- reads
def test_get_plan_and_explain():
    wid = new_wedding(small_family())
    status, out, _ = call(get_plan.handler, http(path={"weddingId": wid}))
    assert status == 404 and out["error"] == "No plan yet. Click Solve."
    run_state_machine({"weddingId": wid})
    status, out, _ = call(get_plan.handler, http(path={"weddingId": wid}))
    assert status == 200 and out["version"] == 1
    status, out, _ = call(explain.handler, http(path={"weddingId": wid, "guestId": "G4"}))
    assert status == 200 and out["guestId"] == "G4" and out["reasons"]
    status, out, _ = call(explain.handler, http(path={"weddingId": wid, "guestId": "G999"}))
    assert status == 404


# --------------------------------------------------------------------------- HT-09
def test_ht09_seat_returns_only_name_and_table():
    wid = new_wedding()
    run_state_machine({"weddingId": wid})
    status, out, _ = call(seat.handler, http(path={"weddingId": wid}, query={"name": "sharma"}))
    assert status == 200 and 0 < len(out) <= 10
    assert all(set(r) == {"name", "tableId"} for r in out)
    status, _, _ = call(seat.handler, http(path={"weddingId": wid}, query={"name": "a"}))
    assert status == 400


# --------------------------------------------------------------------------- HT-07, lock
def test_ht07_lock_full_table_and_keep_apart_give_409_plan_unchanged():
    guests = [guest(f"G{i:02}", f"Guest {i}", f"F{i}") for i in range(12)]
    guests[1]["keep_apart_with"] = "G02"
    wid = new_wedding(guests)
    plan = run_state_machine({"weddingId": wid})

    def do_lock(gid, tid):
        return call(lock.handler, http({"weddingId": wid, "guestId": gid, "tableId": tid}))

    before = common.latest_plan(wid)
    status, out, _ = do_lock("G01", plan["assignments"]["G02"])
    assert status == 409 and out["detail"]["rule"] == "keep_apart"
    assert common.latest_plan(wid) == before

    away = next(t for t in ("T5", "T6") if t != plan["assignments"]["G02"])
    assert do_lock("G01", away)[0] == 200  # G01 off T1 (wherever the solver put it)
    assert do_lock("G02", "T7")[0] == 200
    for gid in ["G00"] + [f"G{i:02}" for i in range(3, 12)]:  # 10 guests -> T1 is 10/10
        assert do_lock(gid, "T1")[0] == 200
    before = common.latest_plan(wid)
    status, out, _ = do_lock("G01", "T1")
    assert status == 409 and out["detail"]["rule"] == "capacity" and "full" in out["error"]
    assert common.latest_plan(wid) == before


def test_lock_then_unlock_bumps_versions():
    wid = new_wedding(small_family())
    run_state_machine({"weddingId": wid})
    status, plan, _ = call(lock.handler, http({"weddingId": wid, "guestId": "G1", "tableId": "T5"}))
    assert status == 200 and plan["version"] == 2 and plan["assignments"]["G1"] == "T5"
    assert plan["locked"] == ["G1"]
    status, plan, _ = call(lock.handler, http({"weddingId": wid, "guestId": "G1", "tableId": None}))
    assert status == 200 and plan["version"] == 3 and plan["locked"] == []
    # a later solve keeps nothing pinned; a lock survives a re-solve
    call(lock.handler, http({"weddingId": wid, "guestId": "G3", "tableId": "T7"}))
    plan = run_state_machine({"weddingId": wid})
    assert plan["assignments"]["G3"] == "T7" and plan["locked"] == ["G3"]


# --------------------------------------------------------------------------- lane B feedback
def test_engine_uses_the_real_solver():
    from handlers import engine

    assert engine.ENGINE == "solver.api" and engine.api.__name__ == "solver.api"


def test_bad_enum_values_are_row_errors_blank_gets_defaults():
    rows = [
        guest("B1", "Teen", "F", age="teen"),
        guest("B2", "Maybe Wheels", "F", wheelchair="maybe"),
        guest("B3", "Maybe Comes", "F", rsvp="maybe"),
        guest("B4", "Blank", "F", age="", wheelchair="", rsvp=""),
    ]
    status, out, _ = call(create_wedding.handler, http({"hallId": "lawn_tent", "guests": rows}))
    assert status == 400
    assert {(d["row"], d["field"]) for d in out["detail"]} == {
        (2, "age_group"),
        (3, "wheelchair"),
        (4, "rsvp"),
    }
    status, _, _ = call(create_wedding.handler, http({"hallId": "lawn_tent", "guests": rows[3:]}))
    assert status == 200


def test_rsvp_keep_apart_can_name_an_existing_guest():
    wid = new_wedding(small_family())
    run_state_machine({"weddingId": wid})
    late = [guest("N1", "Late Rao", "NEW", rsvp="late", apart="G1"), guest("N2", "Bad", "NEW")]
    late[1]["rsvp"] = "maybe"
    with pytest.raises(common.BadRequest) as e:
        validate.handler({"weddingId": wid, "guests": late})
    assert [(d["row"], d["field"]) for d in e.value.detail] == [(3, "rsvp")]
    out = validate.handler({"weddingId": wid, "guests": late[:1]})
    assert out["newGuests"][0]["keep_apart_with"] == "G1"
    plan = run_state_machine({"weddingId": wid, "guests": late[:1]})
    assert plan["assignments"]["N1"] != plan["assignments"]["G1"]


def test_upload_warnings_pass_through_with_field_and_agreed_wording():
    rows = [
        guest("W1", "Blank Age", "F", age=""),
        guest("W2", "Ghost Link", "F", apart="G999"),
        guest("W3", "Self Link", "F", apart="W3"),
    ]
    status, out, _ = call(create_wedding.handler, http({"hallId": "lawn_tent", "guests": rows}))
    assert status == 200
    assert out["warnings"] == [
        {"row": 2, "field": "age_group", "message": "age_group is blank; using adult"},
        {
            "row": 3,
            "field": "keep_apart_with",
            "message": "keep_apart_with G999 not found; ignored",
        },
        {
            "row": 4,
            "field": "keep_apart_with",
            "message": "keep_apart_with W3 is the guest themself; ignored",
        },
    ]
    status, out, _ = call(
        create_wedding.handler,
        http({"hallId": "lawn_tent", "guests": [guest("W4", "No Side", "F", side="")]}),
    )
    assert status == 400 and out["detail"] == [
        {"row": 2, "field": "side", "message": "side is required"}
    ]
    status, out, _ = call(
        create_wedding.handler,
        http({"hallId": "lawn_tent", "guests": rows[:1] + [guest("W5", "Clean", "F")]}),
    )
    assert status == 200


# --------------------------------------------------------------------------- API-09 (A-13)
def test_api09_parse_rule_reads_keep_apart_and_keep_together():
    wid = new_wedding(small_family())
    for text, kind in [
        ("Keep Asha Rao away from Mohan Iyer", "keep_apart"),
        ("keep asha rao with mohan iyer", "keep_together"),
    ]:
        status, out, _ = call(parse_rule.handler, http({"weddingId": wid, "text": text}))
        assert status == 200, out
        assert out["rule"] == {"type": kind, "guestIds": ["G1", "G3"], "text": text}


def test_api09_parse_rule_errors():
    wid = new_wedding(small_family())
    # "Rao" matches two guests, so it is refused rather than guessed
    for text in ["Keep Rao away from Mohan Iyer", "Seat everyone nicely", "x" * 300]:
        status, out, _ = call(parse_rule.handler, http({"weddingId": wid, "text": text}))
        assert status == 400 and "two guests" in out["error"], (text, out)
    status, out, _ = call(parse_rule.handler, http({"weddingId": wid, "text": "  "}))
    assert status == 400 and "Keep <name> away from <name>" in out["error"]
    status, out, _ = call(parse_rule.handler, http({"weddingId": wid}))
    assert status == 400 and "text" in out["error"]
    status, out, _ = call(
        parse_rule.handler, http({"weddingId": "w_zzzzzzzz", "text": "Keep A away from B"})
    )
    assert status == 404


# --------------------------------------------------------------------------- test round R5 (F6)
def test_stale_base_version_is_409_never_an_overwrite():
    wid = new_wedding(small_family())
    body = {"assignments": {}, "locked": [], "score": {}, "moved": [], "conflicts": []}
    common.save_plan(wid, body, "solve")
    common.save_plan(wid, body, "lock", base_version=1)  # v2, made from v1
    with pytest.raises(common.VersionConflict):
        common.save_plan(wid, {**body, "locked": ["G1"]}, "lock", base_version=1)  # also from v1
    assert common.latest_plan(wid)["version"] == 2 and common.latest_plan(wid)["locked"] == []


def test_parallel_pins_both_land(monkeypatch):
    """Two pins read the same version: the slower one re-reads and pins on top."""
    wid = new_wedding(small_family())
    run_state_machine({"weddingId": wid})
    real_save = common.save_plan
    raced = []

    def save_after_a_rival_pin(*args, **kwargs):
        if not raced:  # a rival pin lands between our read and our write
            raced.append(1)
            call(lock.handler, http({"weddingId": wid, "guestId": "G3", "tableId": "T7"}))
        return real_save(*args, **kwargs)

    monkeypatch.setattr(common, "save_plan", save_after_a_rival_pin)
    status, plan, _ = call(lock.handler, http({"weddingId": wid, "guestId": "G1", "tableId": "T5"}))
    assert status == 200 and plan["version"] == 3
    assert sorted(plan["locked"]) == ["G1", "G3"] and plan["assignments"]["G3"] == "T7"


def test_solve_saved_over_a_newer_pin_is_409():
    """A pin saved while the solver ran is not dropped: SavePlan refuses the stale plan."""
    wid = new_wedding(small_family())
    run_state_machine({"weddingId": wid})
    step = solve.handler(validate.handler({"weddingId": wid}))
    assert step["baseVersion"] == 1
    call(lock.handler, http({"weddingId": wid, "guestId": "G1", "tableId": "T5"}))  # v2
    with pytest.raises(common.VersionConflict):
        save_plan.handler(check_rules.handler(step))
    assert common.latest_plan(wid)["locked"] == ["G1"]

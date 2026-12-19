"""UT-IMP-*: guest import and normalisation (LANE_B_SOLVER.md sections 5 and 11.2)."""

from pathlib import Path

import pytest

from solver.model import (
    Guest,
    guests_to_rows,
    load_guests_csv,
    parse_csv_text,
    parse_guests,
)

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[3]
HEADER = "guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp"


def row(**overrides) -> dict:
    base = {
        "guest_id": "G1",
        "name": "Dadi Mehta",
        "family_group": "MEHTA",
        "side": "bride",
        "age_group": "elderly",
        "wheelchair": "no",
        "keep_apart_with": "",
        "rsvp": "yes",
    }
    return base | overrides


def messages(issues: list[dict]) -> list[str]:
    return [i["message"] for i in issues]


# --------------------------------------------------------------------------- UT-IMP-01..09


def test_ut_imp_01_missing_columns_listed_together():
    text = "guest_id,name,family_group,age_group,wheelchair,keep_apart_with\nG1,A,F,adult,no,\n"
    guests, warnings, errors = parse_csv_text(text)
    assert guests == [] and warnings == []
    assert errors == [{"row": 1, "field": "header", "message": "Missing columns: side, rsvp"}]


def test_ut_imp_02_excel_bom_stripped(tmp_path):
    p = tmp_path / "bom.csv"
    p.write_bytes(
        b"\xef\xbb\xbf" + f"{HEADER}\nG1,Dadi Mehta,MEHTA,bride,elderly,no,,yes\n".encode()
    )
    guests, _, errors = load_guests_csv(p)
    assert errors == []
    assert guests[0].guest_id == "G1"


def test_ut_imp_03_cp1252_fallback(tmp_path):
    p = tmp_path / "cp1252.csv"
    p.write_bytes(f"{HEADER}\nG1,Zoë Kapoor,KAPOOR_1,bride,adult,no,,yes\n".encode("cp1252"))
    guests, _, errors = load_guests_csv(p)
    assert errors == []
    assert guests[0].name == "Zoë Kapoor"


@pytest.mark.parametrize(
    "value, expected",
    [
        ("Yes", True),
        ("Y", True),
        ("TRUE", True),
        ("1", True),
        ("", False),
        ("n", False),
        ("0", False),
    ],
)
def test_ut_imp_04_wheelchair_values(value, expected):
    guests, _, errors = parse_guests([row(wheelchair=value)])
    assert errors == []
    assert guests[0].wheelchair is expected


def test_ut_imp_04_case_normalised():
    guests, _, errors = parse_guests(
        [row(side=" Bride ", age_group="ELDERLY", rsvp="Late", family_group=" mehta_1 ")]
    )
    assert errors == []
    g = guests[0]
    assert (g.side, g.age_group, g.rsvp, g.family_group) == ("bride", "elderly", "late", "MEHTA_1")


def test_ut_imp_05_unknown_keep_apart_ignored_with_warning():
    guests, warnings, errors = parse_guests([row(), row(guest_id="G2", keep_apart_with="G999")])
    assert errors == []
    assert guests[1].keep_apart == ()
    assert warnings == [
        {"row": 3, "field": "keep_apart_with", "message": "keep_apart_with G999 not found; ignored"}
    ]


def test_ut_imp_06_all_bad_rows_reported():
    rows = [
        row(),
        row(guest_id="", name="No Id"),  # row 3
        row(guest_id="G2", side="B"),  # row 4
        row(guest_id="G3"),
        row(guest_id="G1", name="Dup"),  # row 6
    ]
    guests, _, errors = parse_guests(rows)
    assert [(e["row"], e["field"]) for e in errors] == [
        (3, "guest_id"),
        (4, "side"),
        (6, "guest_id"),
    ]
    assert [g.guest_id for g in guests] == ["G1", "G3"]


def test_ut_imp_07_extra_column_ignored():
    text = f"{HEADER},notes\nG1,Dadi Mehta,MEHTA,bride,elderly,no,,yes,likes the heater\n"
    guests, warnings, errors = parse_csv_text(text)
    assert errors == [] and warnings == []
    assert len(guests) == 1


def test_ut_imp_09_rsvp_no_kept_but_not_seated():
    guests, _, errors = parse_guests([row(), row(guest_id="G2", rsvp="no")])
    assert errors == []
    assert [g.guest_id for g in guests] == ["G1", "G2"]
    assert [g.seated for g in guests] == [True, False]


# --------------------------------------------------------------------------- error wording
# The first four must match the upload screen's browser check word for word (lane C).


@pytest.mark.parametrize(
    "overrides, field, message",
    [
        ({"guest_id": "  "}, "guest_id", "guest_id is required"),
        ({"name": ""}, "name", "name is required"),
        ({"side": "B"}, "side", "side must be bride or groom (got 'B')"),
        ({"side": " "}, "side", "side is required"),
        (
            {"age_group": "teen"},
            "age_group",
            "age_group must be child, adult or elderly (got 'teen')",
        ),
        ({"wheelchair": "maybe"}, "wheelchair", "wheelchair must be yes or no (got 'maybe')"),
        ({"rsvp": "maybe"}, "rsvp", "rsvp must be yes, no or late (got 'maybe')"),
    ],
)
def test_error_messages(overrides, field, message):
    guests, _, errors = parse_guests([row(**overrides)])
    assert guests == []
    assert errors == [{"row": 2, "field": field, "message": message}]


def test_duplicate_message():
    _, _, errors = parse_guests([row(guest_id="G051"), row(guest_id="G051")])
    assert errors == [{"row": 3, "field": "guest_id", "message": "duplicate guest_id G051"}]


# --------------------------------------------------------------------------- defaults


def test_blanks_get_defaults():
    guests, warnings, errors = parse_guests(
        [row(family_group="", age_group="", wheelchair="", rsvp="")]
    )
    assert errors == []
    g = guests[0]
    assert (g.family_group, g.age_group, g.wheelchair, g.rsvp) == ("SOLO_G1", "adult", False, "yes")
    assert warnings == [
        {"row": 2, "field": "age_group", "message": "age_group is blank; using adult"}
    ]


def test_missing_keys_in_json_rows_count_as_blank():
    guests, _, errors = parse_guests([{"guest_id": "G1", "name": "A", "side": "groom"}])
    assert errors == []
    assert guests[0].rsvp == "yes" and guests[0].family_group == "SOLO_G1"


def test_non_dict_row():
    _, _, errors = parse_guests(["G1,A"])
    assert errors == [{"row": 2, "field": "", "message": "row must be an object"}]


def test_blank_lines_skipped_but_row_numbers_kept():
    text = f"{HEADER}\nG1,A,F,bride,adult,no,,yes\n\n,,,,,,,\nG2,B,F,martian,adult,no,,yes\n"
    guests, _, errors = parse_csv_text(text)
    assert [g.guest_id for g in guests] == ["G1"]
    assert errors[0]["row"] == 5


def test_header_case_and_spaces_tolerated():
    text = " Guest_ID ,Name,family_group,SIDE,age_group,wheelchair,keep_apart_with,rsvp\n"
    text += "G1,A,F,bride,adult,no,,yes\n"
    guests, _, errors = parse_csv_text(text)
    assert errors == [] and guests[0].guest_id == "G1"


# --------------------------------------------------------------------------- keep-apart


def test_keep_apart_symmetric_and_deduplicated():
    guests, warnings, errors = parse_guests(
        [
            row(guest_id="G1", keep_apart_with="G2; G3;;"),
            row(guest_id="G2", keep_apart_with="G1"),
            row(guest_id="G3"),
        ]
    )
    assert errors == [] and warnings == []
    by_id = {g.guest_id: g for g in guests}
    assert by_id["G1"].keep_apart == ("G2", "G3")
    assert by_id["G2"].keep_apart == ("G1",)
    assert by_id["G3"].keep_apart == ("G1",)


def test_keep_apart_with_self_ignored():
    guests, warnings, _ = parse_guests([row(keep_apart_with="G1")])
    assert guests[0].keep_apart == ()
    assert messages(warnings) == ["keep_apart_with G1 is the guest themself; ignored"]


def test_keep_apart_to_a_rejected_row_is_dropped():
    guests, warnings, errors = parse_guests(
        [row(keep_apart_with="G2"), row(guest_id="G2", side="x")]
    )
    assert len(errors) == 1
    assert guests[0].keep_apart == ()
    assert messages(warnings) == ["keep_apart_with G2 not found; ignored"]


# --------------------------------------------------------------------------- files and round trip


def test_tiny_fixture():
    guests, warnings, errors = load_guests_csv(FIXTURES / "tiny_guests.csv")
    assert errors == [] and warnings == []
    by_id = {g.guest_id: g for g in guests}
    assert by_id["G2"].keep_apart == ("G5",) and by_id["G5"].keep_apart == ("G2",)
    assert by_id["G4"].wheelchair and by_id["G3"].is_child and by_id["G1"].is_grown_up


def test_sample_wedding_loads_clean():
    guests, warnings, errors = load_guests_csv(REPO / "data" / "sample_wedding.csv")
    assert errors == [] and warnings == []
    assert len(guests) == 400
    assert sum(g.seated for g in guests) == 394
    assert sum(g.wheelchair for g in guests) == 12
    assert sum(len(g.keep_apart) for g in guests) == 12  # 6 pairs, both directions
    assert {g.guest_id: g for g in guests}["G002"].keep_apart == ("G117",)


def test_round_trip():
    guests, _, _ = load_guests_csv(REPO / "data" / "sample_wedding.csv")
    again, warnings, errors = parse_guests(guests_to_rows(guests))
    assert (again, warnings, errors) == (guests, [], [])


def test_guest_is_immutable():
    g = parse_guests([row()])[0][0]
    assert isinstance(g, Guest)
    with pytest.raises(AttributeError):
        g.name = "x"  # type: ignore[misc]


def test_ut_imp_long_cells_are_row_errors_not_crashes():
    """Test round R1 (F1): 600 x 700-char names overflowed one DynamoDB item -> 500."""
    _, _, errors = parse_guests(
        [row(name="N" * 101), row(guest_id="G" * 41), row(guest_id="G3", name="N" * 100)]
    )
    assert [(e["row"], e["field"]) for e in errors] == [(2, "name"), (3, "guest_id")]
    assert "longer than 100" in errors[0]["message"]

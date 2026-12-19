"""B-11: the plain-language rule parser (regex fallback for POST /parse-rule)."""

import pytest

from solver import api
from solver.rules_text import MAX_TEXT

from .test_api import g, guests_from


@pytest.fixture(scope="module")
def people():
    return guests_from(
        [
            g("G1", "VERMA", name="Raju Verma"),
            g("G2", "VERMA", name="Mohan Verma"),
            g("G3", "PATEL", name="Brij Mohan Patel"),
            g("G4", "SHARMA", name="Kamla Devi Sharma", age="elderly"),
            g("G5", "RAO", name="Anand Rao"),
            g("G6", "RAO", name="Anand Rao"),  # a duplicate name: never guessed
            g("G7", "KHAN", name="Salman and Sons Khan"),  # a name containing "and"
            g("G8", "IYER", name="Lakshmi Iyer"),
        ]
    )


def rule(text, guests):
    return api.parse_rule_text(text, guests)


def test_contract_example(sample_guests):
    text = "Keep Raju Verma away from Mohan Verma"
    assert rule(text, sample_guests) == {
        "type": "keep_apart",
        "guestIds": ["G002", "G117"],
        "text": text,
    }


@pytest.mark.parametrize(
    "text",
    [
        "Keep Raju Verma away from Mohan Verma",
        "keep raju verma apart from mohan verma.",
        "Please keep RAJU VERMA far away from Mohan Verma!",
        "Keep Raju Verma and Mohan Verma apart",
        "Seat Raju Verma and Mohan Verma at different tables",
        "Separate Raju Verma and Mohan Verma",
        "Separate Raju Verma from Mohan Verma",
        "Don't seat Raju Verma with Mohan Verma",
        "Don\u2019t seat Raju Verma next to Mohan Verma",
        "Never put Raju Verma at the same table as Mohan Verma",
        "Do not seat Raju Verma and Mohan Verma together",
        "Raju Verma and Mohan Verma must not sit together",
        "Raju Verma and Mohan Verma shouldn't be at the same table",
        "Raju Verma should not sit with Mohan Verma",
        "Raju Verma can't sit next to Mohan Verma",
    ],
)
def test_keep_apart_phrasings(people, text):
    r = rule(text, people)
    assert r is not None, text
    assert r["type"] == "keep_apart" and r["guestIds"] == ["G1", "G2"]


@pytest.mark.parametrize(
    "text",
    [
        "Keep Kamla Devi Sharma with Lakshmi Iyer",
        "Seat Kamla Devi Sharma next to Lakshmi Iyer",
        "Put Kamla Devi Sharma at the same table as Lakshmi Iyer",
        "Keep Kamla Devi Sharma and Lakshmi Iyer together",
        "Kamla Devi Sharma and Lakshmi Iyer should sit together",
        "Kamla Devi Sharma must sit with Lakshmi Iyer",
    ],
)
def test_keep_together_phrasings(people, text):
    r = rule(text, people)
    assert r is not None, text
    assert r["type"] == "keep_together" and r["guestIds"] == ["G4", "G8"]


def test_order_follows_the_sentence(people):
    assert rule("Keep Mohan Verma away from Raju Verma", people)["guestIds"] == ["G2", "G1"]


def test_text_is_returned_as_typed_but_tidied(people):
    r = rule("  Keep  Raju Verma   away from Mohan Verma.  ", people)
    assert r["text"] == "Keep Raju Verma away from Mohan Verma."


def test_guest_ids_and_unique_parts_of_names(people):
    assert rule("keep g1 away from g2", people)["guestIds"] == ["G1", "G2"]
    assert rule("Keep Raju away from Brij", people)["guestIds"] == ["G1", "G3"]
    # The full name inside a longer phrase still finds the guest.
    assert rule("Keep uncle Raju Verma away from Mohan Verma", people)["guestIds"] == ["G1", "G2"]


def test_curly_apostrophes_match_either_way():
    for stored, typed in [("Rohan D\u2019Souza", "D'Souza"), ("Rohan D'Souza", "D\u2019Souza")]:
        guests = guests_from([g("G1", "DSOUZA", name=stored), g("G2", "IYER", name="Lakshmi Iyer")])
        r = rule(f"Keep Rohan {typed} away from Lakshmi Iyer", guests)
        assert r is not None and r["guestIds"] == ["G1", "G2"], (stored, typed)


def test_names_containing_a_separator_word(people):
    r = rule("Keep Salman and Sons Khan and Lakshmi Iyer apart", people)
    assert r["guestIds"] == ["G7", "G8"]


@pytest.mark.parametrize(
    "text",
    [
        "Keep Anand Rao away from Raju Verma",  # two guests called Anand Rao
        "Keep Mohan away from Raju Verma",  # "Mohan" is in two names
        "Keep Raju Verma away from Raju Verma",  # the same guest twice
        "Keep Raju Verma away from Somebody Else",  # not a guest
        "Seat Kamla Devi Sharma near the heater",  # a place, not a guest
        "Raju Verma likes Mohan Verma",  # not a rule
        # More than one rule or one person: never drop the extra words silently.
        "Keep Raju Verma away from Mohan Verma and his wife",
        "Keep Raju Verma away from Mohan Verma; keep G4 with G8",
        "keep raju verma with mohan verma not",
        "Keep Raju Verma away from Mohan Verma, Lakshmi Iyer",
        "",
        "   ",
    ],
)
def test_not_understood_returns_none(people, text):
    assert rule(text, people) is None


def test_bad_input_returns_none(people):
    assert rule(None, people) is None
    assert rule("Keep Raju Verma away from Mohan Verma", []) is None
    long = "Keep Raju Verma away from Mohan Verma " + "x" * MAX_TEXT
    assert rule(long, people) is None


def test_negation_wins_over_together(people):
    # "seat X with Y" is keep_together, but not when it's negated.
    assert rule("Never seat Raju Verma with Mohan Verma", people)["type"] == "keep_apart"
    assert rule("Seat Raju Verma with Mohan Verma", people)["type"] == "keep_together"

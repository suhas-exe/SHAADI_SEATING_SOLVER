from pathlib import Path

import pytest

from solver.hall import load_hall
from solver.model import load_guests_csv

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[3]
HALLS = REPO / "data" / "halls"
HALL_IDS = ("lawn_tent", "banquet_hall", "rooftop_terrace")


@pytest.fixture(scope="session")
def tiny_guests():
    guests, _, errors = load_guests_csv(FIXTURES / "tiny_guests.csv")
    assert not errors
    return guests


@pytest.fixture(scope="session")
def tiny_hall():
    return load_hall(FIXTURES / "tiny_hall.json")


@pytest.fixture(scope="session")
def sample_guests():
    guests, _, errors = load_guests_csv(REPO / "data" / "sample_wedding.csv")
    assert not errors
    return guests


@pytest.fixture(scope="session")
def lawn_tent():
    return load_hall(HALLS / "lawn_tent.json")

"""Guest import and normalisation (docs/contract.md section 2.1, LANE_B_SOLVER.md section 5).

`parse_guests` takes rows as dicts with the CSV column names as keys and string values
(what PapaParse or `csv.DictReader` produce) and returns `(guests, warnings, errors)`.
Each warning/error is `{"row": int, "field": str, "message": str}`; the header is row 1,
so the first guest is row 2 (OQ-12). Header problems are reported as row 1, field "header".

The first four error messages are shared word for word with the browser check in the
upload screen (lane C); keep them in step.
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from pathlib import Path

COLUMNS = (
    "guest_id",
    "name",
    "family_group",
    "side",
    "age_group",
    "wheelchair",
    "keep_apart_with",
    "rsvp",
)
SIDES = ("bride", "groom")
AGE_GROUPS = ("child", "adult", "elderly")
RSVPS = ("yes", "no", "late")
_YES = {"yes", "y", "true", "1"}
_NO = {"no", "n", "false", "0"}
# Longest text per column. Keeps 600 guests well inside one DynamoDB item (400 KB):
# longer cells were a 500 instead of a row error.
MAX_LEN = {"guest_id": 40, "name": 100, "family_group": 60, "keep_apart_with": 200}


@dataclass(frozen=True, slots=True)
class Guest:
    guest_id: str
    name: str
    family_group: str  # upper-case; SOLO_<guest_id> when blank
    side: str  # bride | groom
    age_group: str  # child | adult | elderly
    wheelchair: bool
    keep_apart: tuple[str, ...]  # sorted, symmetric, only ids that exist
    rsvp: str  # yes | no | late

    @property
    def seated(self) -> bool:
        """Guests with rsvp 'no' are kept in the list but not seated (OQ-10)."""
        return self.rsvp != "no"

    @property
    def is_child(self) -> bool:
        return self.age_group == "child"

    @property
    def is_elderly(self) -> bool:
        return self.age_group == "elderly"

    @property
    def is_grown_up(self) -> bool:
        """Adult or elderly: counts as 'an adult of their family' for children (OQ-13)."""
        return self.age_group != "child"


def _issue(row: int, field: str, message: str) -> dict:
    return {"row": row, "field": field, "message": message}


def _cell(raw: dict, column: str) -> str:
    value = raw.get(column)
    return "" if value is None else str(value).strip()


def _normalise_keys(raw: dict) -> dict:
    # Header names are matched case-insensitively and without surrounding spaces or a BOM.
    out = {}
    for k, v in raw.items():
        if isinstance(k, str):
            out[k.replace("\ufeff", "").strip().lower()] = v
    return out


def parse_guests(rows: list[dict]) -> tuple[list[Guest], list[dict], list[dict]]:
    """Validate and normalise guest rows. Errors are collected for every row."""
    warnings: list[dict] = []
    errors: list[dict] = []
    parsed: list[tuple[int, dict]] = []  # (row number, normalised fields)
    seen: set[str] = set()

    for i, raw in enumerate(rows):
        row = i + 2
        if not isinstance(raw, dict):
            errors.append(_issue(row, "", "row must be an object"))
            continue
        raw = _normalise_keys(raw)
        if not any(_cell(raw, c) for c in COLUMNS):
            continue  # blank line (e.g. Excel's trailing ",,,,,,,"): skipped, row number kept
        bad = False
        for col, limit in MAX_LEN.items():
            if len(_cell(raw, col)) > limit:
                errors.append(_issue(row, col, f"{col} is longer than {limit} characters"))
                bad = True

        gid = _cell(raw, "guest_id")
        if not gid:
            errors.append(_issue(row, "guest_id", "guest_id is required"))
            bad = True
        elif gid in seen:
            errors.append(_issue(row, "guest_id", f"duplicate guest_id {gid}"))
            bad = True
        seen.add(gid)

        name = _cell(raw, "name")
        if not name:
            errors.append(_issue(row, "name", "name is required"))
            bad = True

        side_raw = _cell(raw, "side")
        side = side_raw.lower()
        if not side:
            errors.append(_issue(row, "side", "side is required"))
            bad = True
        elif side not in SIDES:
            errors.append(_issue(row, "side", f"side must be bride or groom (got '{side_raw}')"))
            bad = True

        age_raw = _cell(raw, "age_group")
        age = age_raw.lower()
        if not age:
            age = "adult"
            warnings.append(_issue(row, "age_group", "age_group is blank; using adult"))
        elif age not in AGE_GROUPS:
            errors.append(
                _issue(
                    row, "age_group", f"age_group must be child, adult or elderly (got '{age_raw}')"
                )
            )
            bad = True

        wc_raw = _cell(raw, "wheelchair")
        wc = wc_raw.lower()
        if wc in _YES:
            wheelchair = True
        elif wc in _NO or not wc:
            wheelchair = False
        else:
            errors.append(
                _issue(row, "wheelchair", f"wheelchair must be yes or no (got '{wc_raw}')")
            )
            bad = True

        rsvp_raw = _cell(raw, "rsvp")
        rsvp = rsvp_raw.lower() or "yes"
        if rsvp not in RSVPS:
            errors.append(_issue(row, "rsvp", f"rsvp must be yes, no or late (got '{rsvp_raw}')"))
            bad = True

        if bad:
            continue
        links = [s.strip() for s in _cell(raw, "keep_apart_with").split(";")]
        parsed.append(
            (
                row,
                {
                    "guest_id": gid,
                    "name": name,
                    "family_group": _cell(raw, "family_group").upper() or f"SOLO_{gid}",
                    "side": side,
                    "age_group": age,
                    "wheelchair": wheelchair,
                    "links": [s for s in links if s],
                    "rsvp": rsvp,
                },
            )
        )

    # Keep-apart: drop unknown or self links (with a warning), then make it symmetric.
    ids = {f["guest_id"] for _, f in parsed}
    apart: dict[str, set[str]] = {gid: set() for gid in ids}
    for row, f in parsed:
        gid = f["guest_id"]
        for other in f["links"]:
            if other == gid:
                warnings.append(
                    _issue(
                        row,
                        "keep_apart_with",
                        f"keep_apart_with {other} is the guest themself; ignored",
                    )
                )
            elif other not in ids:
                warnings.append(
                    _issue(row, "keep_apart_with", f"keep_apart_with {other} not found; ignored")
                )
            else:
                apart[gid].add(other)
                apart[other].add(gid)

    guests = [
        Guest(
            guest_id=f["guest_id"],
            name=f["name"],
            family_group=f["family_group"],
            side=f["side"],
            age_group=f["age_group"],
            wheelchair=f["wheelchair"],
            keep_apart=tuple(sorted(apart[f["guest_id"]])),
            rsvp=f["rsvp"],
        )
        for _, f in parsed
    ]
    return guests, warnings, errors


def decode_csv_bytes(data: bytes) -> str:
    """UTF-8 (a BOM is stripped); falls back to cp1252 for Excel exports."""
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252")


def parse_csv_text(text: str) -> tuple[list[Guest], list[dict], list[dict]]:
    """Check the header (all missing columns in one error), then parse the rows."""
    # csv.reader (not DictReader) so blank lines keep their row numbers; parse_guests skips them.
    records = list(csv.reader(io.StringIO(text.lstrip("\ufeff"), newline="")))
    header = [h.strip().lower() for h in records[0]] if records else []
    missing = [c for c in COLUMNS if c not in header]
    if missing:
        return [], [], [_issue(1, "header", "Missing columns: " + ", ".join(missing))]
    rows = [dict(zip(header, rec, strict=False)) for rec in records[1:]]
    return parse_guests(rows)


def load_guests_csv(path) -> tuple[list[Guest], list[dict], list[dict]]:
    return parse_csv_text(decode_csv_bytes(Path(path).read_bytes()))


def guests_to_rows(guests: list[Guest]) -> list[dict]:
    """Normalised rows with the CSV column names; parse_guests(guests_to_rows(g)) == (g, [], [])."""
    return [
        {
            "guest_id": g.guest_id,
            "name": g.name,
            "family_group": g.family_group,
            "side": g.side,
            "age_group": g.age_group,
            "wheelchair": "yes" if g.wheelchair else "no",
            "keep_apart_with": ";".join(g.keep_apart),
            "rsvp": g.rsvp,
        }
        for g in guests
    ]

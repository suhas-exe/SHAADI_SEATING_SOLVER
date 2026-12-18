"""TEMPORARY stand-in for lane B's `solver.api` (same signatures, contract-shaped output).

Only used by `handlers.engine` while `backend/solver/` is absent. It seats guests with a
simple capacity fill and checks capacity, wheelchair and keep-apart rules. It is NOT
the real solver: no annealing, no warmth, no minimal-change RSVP. Delete at A-07.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path

COLUMNS = [
    "guest_id",
    "name",
    "family_group",
    "side",
    "age_group",
    "wheelchair",
    "keep_apart_with",
    "rsvp",
]
_YES = {"yes", "y", "true", "1"}
_NO = {"no", "n", "false", "0"}


# --------------------------------------------------------------------------- input


def load_hall(path_or_dict):
    if isinstance(path_or_dict, dict):
        return path_or_dict
    return json.loads(Path(path_or_dict).read_text(encoding="utf-8"))


def parse_guests(rows: list[dict]):
    # Messages match lane B's importer word for word (contract.md, OQ-12).
    guests, warnings, errors, seen, row_nos = [], [], [], set(), []
    for i, raw in enumerate(rows):
        row_no = i + 2  # header is row 1 (OQ-12)
        if not isinstance(raw, dict):
            errors.append({"row": row_no, "field": "", "message": "row must be an object"})
            continue
        r = {k: str(raw.get(k) or "").strip() for k in COLUMNS}
        gid = r["guest_id"]
        if not gid:
            errors.append({"row": row_no, "field": "guest_id", "message": "guest_id is required"})
        elif gid in seen:
            errors.append(
                {"row": row_no, "field": "guest_id", "message": f"duplicate guest_id {gid}"}
            )
        seen.add(gid)
        if not r["name"]:
            errors.append({"row": row_no, "field": "name", "message": "name is required"})
        side = r["side"].lower()
        if not side:
            errors.append({"row": row_no, "field": "side", "message": "side is required"})
        elif side not in ("bride", "groom"):
            errors.append(
                {
                    "row": row_no,
                    "field": "side",
                    "message": f"side must be bride or groom (got '{r['side']}')",
                }
            )
        # Blank -> default; a non-blank value outside the allowed list is an error (as lane B).
        age = r["age_group"].lower()
        if not age:
            warnings.append(
                {"row": row_no, "field": "age_group", "message": "age_group is blank; using adult"}
            )
            age = "adult"
        elif age not in ("child", "adult", "elderly"):
            errors.append(
                {
                    "row": row_no,
                    "field": "age_group",
                    "message": (
                        f"age_group must be child, adult or elderly (got '{r['age_group']}')"
                    ),
                }
            )
        wc = r["wheelchair"].lower()
        if wc and wc not in _YES | _NO:
            errors.append(
                {
                    "row": row_no,
                    "field": "wheelchair",
                    "message": f"wheelchair must be yes or no (got '{r['wheelchair']}')",
                }
            )
        rsvp = r["rsvp"].lower() or "yes"
        if rsvp not in ("yes", "no", "late"):
            errors.append(
                {
                    "row": row_no,
                    "field": "rsvp",
                    "message": f"rsvp must be yes, no or late (got '{r['rsvp']}')",
                }
            )
        row_nos.append(row_no)
        guests.append(
            {
                "guest_id": gid,
                "name": r["name"],
                "family_group": r["family_group"].upper() or f"SOLO_{gid}",
                "side": side,
                "age_group": age,
                "wheelchair": "yes" if wc in _YES else "no",
                "keep_apart_with": r["keep_apart_with"],
                "rsvp": rsvp if rsvp in ("yes", "no", "late") else "yes",
            }
        )
    ids = {g["guest_id"] for g in guests}
    for row_no, g in zip(row_nos, guests, strict=True):
        kept = []
        for other in filter(None, (s.strip() for s in g["keep_apart_with"].split(";"))):
            if other == g["guest_id"]:
                msg = f"keep_apart_with {other} is the guest themself; ignored"
            elif other not in ids:
                msg = f"keep_apart_with {other} not found; ignored"
            else:
                kept.append(other)
                continue
            warnings.append({"row": row_no, "field": "keep_apart_with", "message": msg})
        g["keep_apart_with"] = ";".join(kept)
    return guests, warnings, errors


def load_guests_csv(path):
    raw = Path(path).read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
    reader = csv.DictReader(text.splitlines())
    missing = [c for c in COLUMNS if c not in (reader.fieldnames or [])]
    if missing:
        msg = "Missing columns: " + ", ".join(missing)
        return [], [], [{"row": 1, "field": "header", "message": msg}]
    return parse_guests(list(reader))


def guests_to_rows(guests):
    return [dict(g) for g in guests]


# --------------------------------------------------------------------------- helpers


def _seated(guests):
    return [g for g in guests if g["rsvp"] != "no"]


def _tables(hall):
    return {t["id"]: t for t in hall["tables"]}


def _apart(guests):
    pairs = set()
    for g in guests:
        for o in filter(None, g["keep_apart_with"].split(";")):
            pairs.add(tuple(sorted((g["guest_id"], o))))
    return pairs


def _conflict(rule, guest_ids, table_id, message, fix):
    return {
        "rule": rule,
        "guestIds": guest_ids,
        "tableId": table_id,
        "message": message,
        "suggestedFix": fix,
    }


# --------------------------------------------------------------------------- rules


def precheck(guests, hall):
    seated = _seated(guests)
    seats = sum(t["seats"] for t in hall["tables"])
    out = []
    if len(seated) > seats:
        extra = math.ceil((len(seated) - seats) / 10)
        plural = "tables" if extra > 1 else "table"
        out.append(
            _conflict(
                "infeasible_input",
                [],
                None,
                f"{len(seated)} guests, {seats} seats.",
                f"Add {extra} {plural} of 10.",
            )
        )
    acc = sum(t["seats"] for t in hall["tables"] if t["accessible"])
    wheel = [g["guest_id"] for g in seated if g["wheelchair"] == "yes"]
    if len(wheel) > acc:
        out.append(
            _conflict(
                "infeasible_input",
                wheel,
                None,
                f"{len(wheel)} wheelchair users, {acc} accessible seats.",
                "Mark one more table as accessible.",
            )
        )
    return out


def score_plan(guests, hall, plan, prev_plan=None):
    tables = _tables(hall)
    by_id = {g["guest_id"]: g for g in guests}
    a = plan["assignments"]
    conflicts = []
    hard = 0
    count: dict[str, list[str]] = {}
    for gid, tid in a.items():
        count.setdefault(tid, []).append(gid)
    for tid, gids in count.items():
        cap = tables[tid]["seats"] if tid in tables else 0
        if len(gids) > cap:
            hard += len(gids) - cap
            conflicts.append(
                _conflict(
                    "capacity",
                    gids,
                    tid,
                    f"{tid} has {len(gids)} guests for {cap} seats.",
                    "Move guests to a table with free seats.",
                )
            )
    for gid, tid in a.items():
        g = by_id.get(gid)
        if g and g["wheelchair"] == "yes" and not tables.get(tid, {}).get("accessible"):
            hard += 1
            conflicts.append(
                _conflict(
                    "wheelchair",
                    [gid],
                    tid,
                    f"{g['name']} uses a wheelchair but {tid} isn't accessible.",
                    "Move them to an accessible table.",
                )
            )
    for x, y in _apart(guests):
        if x in a and a.get(x) == a.get(y):
            hard += 1
            conflicts.append(
                _conflict(
                    "keep_apart",
                    [x, y],
                    a[x],
                    f"{by_id[x]['name']} and {by_id[y]['name']} must be kept apart"
                    f" but both sit at {a[x]}.",
                    f"Move {by_id[y]['name']} to another table.",
                )
            )
    families: dict[str, set[str]] = {}
    sizes: dict[str, int] = {}
    for g in _seated(guests):
        if g["guest_id"] in a:
            families.setdefault(g["family_group"], set()).add(a[g["guest_id"]])
            sizes[g["family_group"]] = sizes.get(g["family_group"], 0) + 1
    split = sum(len(ts) - 1 for ts in families.values())
    together = sum(1 for f, ts in families.items() if len(ts) == 1 and sizes[f] >= 2)
    score = {"hardBreaks": hard, "soft": round(10.0 * split, 1), "familiesTogether": together}
    return {"score": score, "conflicts": conflicts}


def _fill(guests, hall, assignments):
    tables = _tables(hall)
    free = {tid: t["seats"] for tid, t in tables.items()}
    for tid in assignments.values():
        free[tid] = free.get(tid, 0) - 1
    order = sorted(
        (g for g in _seated(guests) if g["guest_id"] not in assignments),
        key=lambda g: (g["wheelchair"] != "yes", g["family_group"], g["guest_id"]),
    )
    apart: dict[str, set[str]] = {}
    for x, y in _apart(guests):
        apart.setdefault(x, set()).add(y)
        apart.setdefault(y, set()).add(x)
    unplaced = []
    for g in order:
        want_acc = g["wheelchair"] == "yes"
        avoid = {assignments[o] for o in apart.get(g["guest_id"], ()) if o in assignments}
        options = [
            tid
            for tid in tables
            if free[tid] > 0 and (tables[tid]["accessible"] or not want_acc) and tid not in avoid
        ]
        # keep families together: prefer the table the family already uses
        fam = {
            assignments[o["guest_id"]]
            for o in guests
            if o["family_group"] == g["family_group"] and o["guest_id"] in assignments
        }
        options.sort(key=lambda tid: (tid not in fam, tables[tid]["accessible"] and not want_acc))
        if not options:
            unplaced.append(g["guest_id"])
            continue
        assignments[g["guest_id"]] = options[0]
        free[options[0]] -= 1
    return unplaced


def solve(guests, hall, locked=None, *, max_steps=20000, time_limit=8.0, seed=42):
    assignments = dict(locked or {})
    _fill(guests, hall, assignments)
    plan = {"assignments": assignments, "locked": sorted(locked or {}), "moved": []}
    plan.update(score_plan(guests, hall, plan))
    return plan


def rsvp(guests, hall, prev_plan, new_guests, *, max_moves=5, seed=42):
    assignments = dict(prev_plan["assignments"])
    unplaced = _fill(guests, hall, assignments)
    if unplaced:
        out = {k: prev_plan[k] for k in ("assignments", "locked", "score")}
        out["moved"] = []
        out["conflicts"] = [
            _conflict(
                "rsvp_move_cap",
                [g["guest_id"] for g in new_guests],
                None,
                "The late family can't be seated without moving more than 5 guests.",
                "Add 1 table of 10",
            )
        ]
        return out
    plan = {"assignments": assignments, "locked": list(prev_plan.get("locked", [])), "moved": []}
    plan.update(score_plan(guests, hall, plan))
    return plan


def check_move(guests, hall, plan, guest_id, table_id):
    tables = _tables(hall)
    if table_id not in tables:
        return [_conflict("capacity", [guest_id], table_id, f"No table {table_id}.", "")]
    a = dict(plan["assignments"])
    a.pop(guest_id, None)
    taken = sum(1 for t in a.values() if t == table_id)
    cap = tables[table_id]["seats"]
    out = []
    if taken >= cap:
        out.append(
            _conflict(
                "capacity",
                [guest_id],
                table_id,
                f"{table_id} is full ({taken}/{cap}).",
                "Pick a table with a free seat.",
            )
        )
    by_id = {g["guest_id"]: g for g in guests}
    g = by_id[guest_id]
    if g["wheelchair"] == "yes" and not tables[table_id]["accessible"]:
        out.append(
            _conflict(
                "wheelchair",
                [guest_id],
                table_id,
                f"{g['name']} uses a wheelchair but {table_id} isn't accessible.",
                "Pick an accessible table.",
            )
        )
    for x, y in _apart(guests):
        other = y if x == guest_id else x if y == guest_id else None
        if other and a.get(other) == table_id:
            out.append(
                _conflict(
                    "keep_apart",
                    [guest_id, other],
                    table_id,
                    f"{g['name']} and {by_id[other]['name']} must be kept apart.",
                    "Pick another table.",
                )
            )
    return out


def explain(guests, hall, plan, guest_id, prev_plan=None):
    tid = plan["assignments"].get(guest_id)
    tables = _tables(hall)
    by_id = {g["guest_id"]: g for g in guests}
    g = by_id[guest_id]
    taken = sum(1 for t in plan["assignments"].values() if t == tid)
    fam = [
        o
        for o in guests
        if o["family_group"] == g["family_group"] and o["guest_id"] in plan["assignments"]
    ]
    with_fam = sum(1 for o in fam if plan["assignments"][o["guest_id"]] == tid) - 1
    reasons = [f"Table {tid} ({tables[tid]['seats']} seats, {taken} taken)"]
    if len(fam) > 1:
        reasons.append(f"Sitting with {with_fam} of {len(fam) - 1} family members")
    if g["wheelchair"] == "yes":
        reasons.append("Accessible table")
    reasons.append("Placeholder seating (real solver not wired in yet)")
    return {"guestId": guest_id, "tableId": tid, "reasons": reasons}


def parse_rule_text(text, guests):
    return None

"""The ONLY module the Lambda handlers import (signatures in LANE_B_SOLVER.md section 4).

Pure Python, standard library only: no AWS, no environment variables, no file paths
of its own (callers pass paths and limits).

`solve` and `rsvp` return
    {"assignments": {gid: tid}, "locked": [gid],
     "score": {"hardBreaks", "soft", "familiesTogether"}, "moved": [gid], "conflicts": [...]}
and lane A adds `weddingId` and `version`.
"""

from __future__ import annotations

import random
import time

from . import explain as _explain
from . import rsvp as _rsvp
from . import rules_text as _rules_text
from .anneal import anneal
from .conflicts import Seating, plan_conflicts
from .feasibility import precheck as _precheck
from .greedy import greedy
from .hall import Hall
from .hall import load_hall as _load_hall
from .model import Guest, guests_to_rows, load_guests_csv, parse_guests
from .score import Problem, full_score

__all__ = [
    "load_hall",
    "parse_guests",
    "load_guests_csv",
    "guests_to_rows",
    "precheck",
    "solve",
    "rsvp",
    "score_plan",
    "check_move",
    "explain",
    "parse_rule_text",
]

MAX_ATTEMPTS = 3


def load_hall(path_or_dict) -> Hall:
    return _load_hall(path_or_dict)


def precheck(guests: list[Guest], hall) -> list[dict]:
    """Conflicts that make the input impossible to seat; empty if feasible."""
    return _precheck(guests, load_hall(hall))


def _plan(P: Problem, assign: list[int], conflicts: list[dict], move_cost=False) -> dict:
    score = full_score(P, assign, move_cost)
    return {
        "assignments": P.to_assignments(assign),
        "locked": sorted(P.guests[i].guest_id for i in P.locked_at),
        "score": score.as_dict(),
        "moved": [],
        "conflicts": conflicts,
    }


def solve(
    guests: list[Guest],
    hall,
    locked: dict[str, str] | None = None,
    *,
    max_steps: int = 20000,
    time_limit: float = 8.0,
    seed: int = 42,
) -> dict:
    """Seat every guest with rsvp yes/late. Locked guests never move."""
    hall = load_hall(hall)
    P = Problem(guests, hall, locked=locked or {})
    upfront = _precheck(guests, hall)
    if upfront:
        return _plan(P, [P.LIMBO] * len(P.guests), upfront)

    start = time.perf_counter()
    best_assign, best_total = None, None
    for attempt in range(MAX_ATTEMPTS):
        left = time_limit - (time.perf_counter() - start)
        if attempt and left <= 0:
            break
        st = greedy(P, random.Random(seed + attempt) if attempt else None)
        assign, _ = anneal(st, random.Random(seed + attempt), max_steps, max(left, 0.0))
        total = full_score(P, assign).total
        if best_total is None or total < best_total:
            best_assign, best_total = assign, total
        if full_score(P, best_assign).hard == 0:
            break

    plan = _plan(P, best_assign, [])
    if plan["score"]["hardBreaks"]:
        plan["conflicts"] = plan_conflicts(guests, hall, plan["assignments"])
    return plan


def rsvp(
    guests: list[Guest],
    hall,
    prev_plan: dict,
    new_guests: list[Guest],
    *,
    max_moves: int = 5,
    seed: int = 42,
) -> dict:
    """Seat a late family moving at most `max_moves` existing guests (`moved` lists them).

    `guests` is the whole list including the new family.
    """
    return _rsvp.rsvp(
        guests, load_hall(hall), prev_plan, new_guests, max_moves=max_moves, seed=seed
    )


def score_plan(guests: list[Guest], hall, plan: dict, prev_plan: dict | None = None) -> dict:
    """{"score", "conflicts"} for any plan. With `prev_plan`, existing guests whose table
    changed cost 15 each (pinned guests excepted: the planner moved them)."""
    hall = load_hall(hall)
    prev = None
    if prev_plan is not None:
        pinned = set(plan.get("locked", []))
        prev = {g: t for g, t in prev_plan.get("assignments", {}).items() if g not in pinned}
    P = Problem(guests, hall, prev=prev)
    score = full_score(P, P.index_assignments(plan.get("assignments", {})), prev is not None)
    conflicts = plan_conflicts(guests, hall, plan.get("assignments", {})) if score.hard else []
    return {"score": score.as_dict(), "conflicts": conflicts}


def check_move(guests: list[Guest], hall, plan: dict, guest_id: str, table_id: str) -> list[dict]:
    """Hard-rule breaches moving `guest_id` to `table_id` would cause (empty = allowed)."""
    return Seating(guests, load_hall(hall), plan.get("assignments", {})).move_breaches(
        guest_id, table_id
    )


def explain(
    guests: list[Guest], hall, plan: dict, guest_id: str, prev_plan: dict | None = None
) -> dict:
    """{"guestId", "tableId", "reasons": [str, ...]}"""
    return _explain.explain(guests, load_hall(hall), plan, guest_id, prev_plan)


def parse_rule_text(text: str, guests: list[Guest]) -> dict | None:
    """{"type": "keep_apart" | "keep_together", "guestIds": [a, b], "text": text}, or None
    if the sentence isn't understood or a name doesn't match exactly one guest (B-11)."""
    return _rules_text.parse_rule_text(text, guests)

"""Step Functions state 3: rescore from scratch so a bad plan is never returned silently."""

from handlers import common, engine
from handlers.engine import api


def is_rsvp_rejected(plan: dict) -> bool:
    return any(c.get("rule") == "rsvp_move_cap" for c in plan.get("conflicts") or [])


def run(inp: dict) -> dict:
    plan = dict(inp["plan"])
    if is_rsvp_rejected(plan):  # previous plan comes back unchanged (OQ-14)
        return inp
    wedding = common.get_wedding(inp["weddingId"])
    rows = wedding["guests"] + (inp.get("newGuests") or [])
    hall = engine.hall(common.load_hall(inp["hallId"]))
    prev = common.latest_plan(inp["weddingId"]) if inp["mode"] == "rsvp" else None
    result = api.score_plan(engine.guests(rows), hall, plan, prev_plan=prev)
    plan["score"] = result["score"]
    if plan["score"].get("hardBreaks", 0) > 0 and not plan.get("conflicts"):
        plan["conflicts"] = result["conflicts"]
    return {**inp, "plan": plan}


def handler(event, context=None):
    return run(common.parse_event(event))

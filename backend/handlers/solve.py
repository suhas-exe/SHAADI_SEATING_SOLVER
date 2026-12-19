"""Step Functions state 2: run the solver (solve or late-RSVP mode).

Also the direct-Lambda fallback target (abstract 8.3): called by the HTTP API it runs
validate -> solve -> check_rules -> save_plan inline and returns the plan itself.
"""

import os

from handlers import check_rules, common, engine, save_plan, validate
from handlers.engine import api


def run(inp: dict) -> dict:
    wedding = common.get_wedding(inp["weddingId"])
    hall = engine.hall(common.load_hall(inp["hallId"]))
    existing = wedding["guests"]
    prev = common.latest_plan(inp["weddingId"])

    if inp["mode"] == "rsvp":
        new_rows = inp["newGuests"]
        guests = engine.guests(existing + new_rows)
        new_guests = guests[len(existing) :]  # same order as the rows
        plan = api.rsvp(guests, hall, prev, new_guests, max_moves=5)
    else:
        plan = api.solve(
            engine.guests(existing),
            hall,
            locked=engine.locked_map(prev),
            max_steps=int(os.environ.get("SOLVER_MAX_STEPS", "20000")),
            time_limit=float(os.environ.get("SOLVER_TIME_LIMIT_S", "8")),
        )
    # The version this plan was computed from: SavePlan writes exactly the next one,
    # so a lock or RSVP saved meanwhile is a clean 409, not silently overwritten.
    return {**inp, "plan": plan, "baseVersion": int(prev["version"]) if prev else 0}


def pipeline(inp: dict) -> dict:
    step = validate.run(inp)
    step = run(step)
    step = check_rules.run(step)
    return save_plan.run(step)


@common.http_handler
def _inline(event):
    return pipeline(common.parse_event(event))


def handler(event, context=None):
    if common.is_http_event(event):
        return _inline(event, context)
    return run(common.parse_event(event))

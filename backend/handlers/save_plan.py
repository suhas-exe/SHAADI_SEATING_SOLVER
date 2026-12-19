"""Step Functions state 4: save as version n+1 and return the plan JSON."""

from handlers import common
from handlers.check_rules import is_rsvp_rejected


def run(inp: dict) -> dict:
    wedding_id = inp["weddingId"]
    plan = inp["plan"]
    if is_rsvp_rejected(plan):
        # OQ-14: previous plan (same version), no moves, the family is not saved.
        prev = common.require_plan(wedding_id)
        return {**prev, "moved": [], "conflicts": plan["conflicts"]}

    rows = common.get_wedding(wedding_id)["guests"]
    new_rows = inp.get("newGuests") if inp["mode"] == "rsvp" else None
    all_rows = rows + new_rows if new_rows else rows
    if inp["mode"] != "rsvp":
        plan = {**plan, "moved": []}
    saved = common.save_plan(
        wedding_id,
        plan,
        reason=inp["mode"],
        new_rows=all_rows if new_rows else None,
        base_version=inp.get("baseVersion"),
    )
    common.archive_plan_csv(saved, all_rows)
    return saved


def handler(event, context=None):
    return run(common.parse_event(event))

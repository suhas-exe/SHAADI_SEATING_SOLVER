"""GET /explain/{weddingId}/{guestId}: {guestId, tableId, reasons}."""

from handlers import common, engine
from handlers.common import NotFound
from handlers.engine import api


@common.http_handler
def handler(event):
    wedding_id = common.path_param(event, "weddingId")
    guest_id = common.path_param(event, "guestId")
    wedding = common.get_wedding(wedding_id)
    plan = common.require_plan(wedding_id)
    if guest_id not in {r["guest_id"] for r in wedding["guests"]}:
        raise NotFound(f"Guest {guest_id} not found.")
    if guest_id not in plan["assignments"]:
        raise NotFound(f"Guest {guest_id} is not seated (RSVP no).")
    # A guest moved by the last RSVP is explained against the plan before it, so the
    # reasons say "Moved from T.. to make room for the .. family". Others need no extra read.
    prev = None
    if guest_id in plan.get("moved", []) and int(plan["version"]) > 1:
        prev = common.get_plan_version(wedding_id, int(plan["version"]) - 1)
    hall = engine.hall(common.load_hall(wedding["hallId"]))
    return api.explain(engine.guests(wedding["guests"]), hall, plan, guest_id, prev)

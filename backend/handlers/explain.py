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
    hall = engine.hall(common.load_hall(wedding["hallId"]))
    return api.explain(engine.guests(wedding["guests"]), hall, plan, guest_id)

"""POST /lock: {weddingId, guestId, tableId|null} -> new plan version (OQ-7: no re-solve)."""

from handlers import common, engine
from handlers.common import BadRequest, LockConflict, NotFound
from handlers.engine import api


@common.http_handler
def handler(event):
    body = common.parse_event(event)
    wedding_id = common.require(body, "weddingId")
    guest_id = common.require(body, "guestId")
    if "tableId" not in body:
        raise BadRequest("Missing field: tableId (use null to unlock)")
    table_id = body["tableId"]

    wedding = common.get_wedding(wedding_id)
    rows = wedding["guests"]
    plan = common.require_plan(wedding_id)
    if guest_id not in {r["guest_id"] for r in rows}:
        raise NotFound(f"Guest {guest_id} not found.")
    if guest_id not in plan["assignments"]:
        raise BadRequest(f"Guest {guest_id} is not seated (RSVP no).")

    assignments = dict(plan["assignments"])
    locked = [g for g in plan.get("locked", []) if g != guest_id]
    guests = engine.guests(rows)
    hall = engine.hall(common.load_hall(wedding["hallId"]))

    if table_id is not None:
        breaches = api.check_move(guests, hall, plan, guest_id, table_id)
        if breaches:
            first = breaches[0]
            raise LockConflict(first["message"], detail={"rule": first["rule"]})
        assignments[guest_id] = table_id
        locked.append(guest_id)

    new_plan = {"assignments": assignments, "locked": locked, "moved": [], "conflicts": []}
    result = api.score_plan(guests, hall, new_plan, prev_plan=plan)
    new_plan["score"] = result["score"]
    if result["score"].get("hardBreaks", 0) > 0:
        new_plan["conflicts"] = result["conflicts"]
    saved = common.save_plan(wedding_id, new_plan, reason="lock")
    common.archive_plan_csv(saved, rows)
    return saved

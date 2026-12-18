"""Step Functions state 1: load the wedding, decide the mode, validate, precheck."""

from handlers import common, engine
from handlers.common import BadRequest, InfeasibleInput, NotFound
from handlers.engine import api


def run(inp: dict) -> dict:
    wedding_id = inp.get("weddingId")
    if not wedding_id:
        raise BadRequest("Missing field: weddingId")
    wedding = common.get_wedding(wedding_id)
    mode = "rsvp" if "guests" in inp else "solve"
    out = {"weddingId": wedding_id, "mode": mode, "hallId": wedding["hallId"]}
    rows = wedding["guests"]

    if mode == "rsvp":
        new = inp["guests"]
        if not isinstance(new, list) or not new:
            raise BadRequest("Send the late family as a non-empty guests list.")
        existing = {r["guest_id"] for r in rows}
        new_ids = {str(r.get("guest_id") or "").strip() for r in new if isinstance(r, dict)}
        clash = sorted(new_ids & existing)
        if clash:
            raise BadRequest("Guest ids already used: " + ", ".join(clash))
        # Parse the stored rows and the late family together, so a late guest's
        # keep_apart_with can name someone already invited; then keep only the new guests.
        offset = len(rows)
        parsed, _warnings, errors = api.parse_guests(rows + new)
        errors = [{**e, "row": e["row"] - offset} for e in errors if e["row"] > offset + 1]
        if errors:
            raise BadRequest(
                f"{len(errors)} rows have problems. Fix them and try again.", detail=errors
            )
        # Pick the new guests by id, not position, so this never depends on stored rows parsing.
        new_rows = [r for r in api.guests_to_rows(parsed) if r["guest_id"] in new_ids]
        if common.latest_plan(wedding_id) is None:
            raise NotFound("No plan yet. Click Solve.")
        rows = rows + new_rows
        out["newGuests"] = new_rows

    hall = engine.hall(common.load_hall(wedding["hallId"]))
    conflicts = api.precheck(engine.guests(rows), hall)
    if conflicts:
        first = conflicts[0]
        message = f"{first['message']} {first.get('suggestedFix') or ''}".strip()
        raise InfeasibleInput(message, detail=conflicts)
    return out


def handler(event, context=None):
    return run(common.parse_event(event))

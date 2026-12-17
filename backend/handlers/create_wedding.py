"""POST /weddings: {hallId, guests:[...]} or {hallId, sample:true} -> {weddingId}."""

import json

from handlers import common
from handlers.common import MAX_GUESTS, BadRequest
from handlers.engine import api


@common.http_handler
def handler(event):
    body = common.parse_event(event)
    hall_id = common.require(body, "hallId")
    common.load_hall(hall_id)  # 400 "Unknown hall 'x'"

    if body.get("sample") is True:
        guests, warnings, errors = api.load_guests_csv(str(common.sample_csv_path()))
        source = "sample"
    elif isinstance(body.get("guests"), list) and body["guests"]:
        if len(body["guests"]) > MAX_GUESTS:
            raise BadRequest(f"At most {MAX_GUESTS} guests per wedding.")
        guests, warnings, errors = api.parse_guests(body["guests"])
        source = "csv"
    else:
        raise BadRequest("Send a guests list, or sample: true.")

    if errors:
        if all(e.get("row") == 1 for e in errors):  # header problem
            raise BadRequest(errors[0]["message"])
        raise BadRequest(
            f"{len(errors)} rows have problems. Fix them and upload again.", detail=errors
        )

    rows = api.guests_to_rows(guests)
    wedding_id = common.new_wedding_id()
    common.put_wedding(wedding_id, hall_id, rows, source, warnings)
    common.put_object(f"uploads/{wedding_id}.json", json.dumps({"hallId": hall_id, "guests": rows}))

    out = {"weddingId": wedding_id}
    if warnings:
        out["warnings"] = warnings
    return out

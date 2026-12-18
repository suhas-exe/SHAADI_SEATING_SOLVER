"""GET /seat/{weddingId}?name=: public seat finder. Returns only [{name, tableId}] (OQ-6)."""

from handlers import common
from handlers.common import BadRequest

MAX_RESULTS = 10


@common.http_handler
def handler(event):
    wedding_id = common.path_param(event, "weddingId")
    query = (common.query_param(event, "name") or "").strip().casefold()
    if len(query) < 2:
        raise BadRequest("Type at least 2 letters of your name.")
    wedding = common.get_wedding(wedding_id)
    plan = common.require_plan(wedding_id)
    out = []
    for row in wedding["guests"]:
        table_id = plan["assignments"].get(row["guest_id"])
        if table_id and query in row["name"].casefold():
            out.append({"name": row["name"], "tableId": table_id})
            if len(out) == MAX_RESULTS:
                break
    return out

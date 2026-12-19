"""GET /plan/{weddingId}: the latest plan."""

from handlers import common


@common.http_handler
def handler(event):
    wedding_id = common.check_wedding_id(common.path_param(event, "weddingId"))
    return common.require_plan(wedding_id)

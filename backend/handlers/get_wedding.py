"""GET /weddings/{weddingId}: {weddingId, hallId, guests} (OQ-3)."""

from handlers import common


@common.http_handler
def handler(event):
    wedding = common.get_wedding(common.path_param(event, "weddingId"))
    return {
        "weddingId": wedding["weddingId"],
        "hallId": wedding["hallId"],
        "guests": wedding["guests"],
    }

"""POST /parse-rule: {weddingId, text} -> {rule} for the UI to confirm (A-13, ADR-008).

Regex only, through lane B's `solver.api.parse_rule_text`: free, instant and needs no
model access. Nothing is saved here; the UI saves a confirmed keep-apart pair itself.
"""

from handlers import common, engine
from handlers.common import BadRequest
from handlers.engine import api


@common.http_handler
def handler(event):
    body = common.parse_event(event)
    wedding_id = common.require(body, "weddingId")
    text = common.require(body, "text")
    if not isinstance(text, str) or not text.strip():
        raise BadRequest("Type a rule, for example: Keep <name> away from <name>.")
    wedding = common.get_wedding(wedding_id)
    rule = api.parse_rule_text(text, engine.guests(wedding["guests"]))
    if rule is None:
        raise BadRequest("Couldn't match that sentence to two guests on the list.")
    return {"rule": rule}

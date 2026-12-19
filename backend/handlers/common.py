"""Shared helpers for every Lambda handler: events, responses, errors, storage."""

from __future__ import annotations

import base64
import csv
import functools
import io
import json
import logging
import os
import re
import secrets
import string
from datetime import UTC, datetime
from pathlib import Path

logger = logging.getLogger()
logger.setLevel(logging.INFO)

GENERIC_500 = "Something went wrong. Please try again."
MAX_GUESTS = 600

_HERE = Path(__file__).resolve().parent
# `infra/build.ps1` copies data/ into handlers/_data before `sam build`. Locally
# (tests, scripts) fall back to the repo's data/ folder.
DATA_DIR = _HERE / "_data" if (_HERE / "_data").is_dir() else _HERE.parents[1] / "data"

_WEDDING_ID = re.compile(r"^w_[a-z0-9]{1,32}$")
_HALL_ID = re.compile(r"^[a-z0-9_]{1,64}$")


# --------------------------------------------------------------------------- errors


class UserError(Exception):
    """An error the user can act on. `status` is used behind the HTTP API; inside the
    state machine the class name becomes the Step Functions `error`."""

    status = 400

    def __init__(self, message: str, detail=None, status: int | None = None):
        super().__init__(message)
        self.message = message
        self.detail = detail
        if status is not None:
            self.status = status


class BadRequest(UserError):
    status = 400


class NotFound(UserError):
    status = 404


class LockConflict(UserError):
    status = 409


class VersionConflict(UserError):
    status = 409


class InfeasibleInput(UserError):
    status = 422


# --------------------------------------------------------------------------- events


def parse_event(event) -> dict:
    """API Gateway proxy event -> parsed JSON body; Step Functions event -> itself."""
    if isinstance(event, dict) and "body" in event:
        raw = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw).decode("utf-8")
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            raise BadRequest("Request body is not valid JSON.") from None
        if not isinstance(data, dict):
            raise BadRequest("Request body must be a JSON object.")
        return data
    return dict(event or {})


def is_http_event(event) -> bool:
    return isinstance(event, dict) and ("requestContext" in event or "body" in event)


def path_param(event: dict, name: str) -> str:
    value = (event.get("pathParameters") or {}).get(name)
    if not value:
        raise BadRequest(f"Missing {name} in the URL.")
    return value


def query_param(event: dict, name: str) -> str | None:
    return (event.get("queryStringParameters") or {}).get(name)


def require(body: dict, field: str):
    value = body.get(field)
    if value in (None, ""):
        raise BadRequest(f"Missing field: {field}")
    return value


# --------------------------------------------------------------------------- responses


def _allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGIN", "http://localhost:5173")
    return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]


def cors_headers(event=None) -> dict:
    allowed = _allowed_origins()
    headers = (event or {}).get("headers") or {}
    origin = headers.get("origin") or headers.get("Origin")
    chosen = origin if origin in allowed else allowed[0]
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": chosen,
        "Vary": "Origin",
    }


def ok(body, status: int = 200, event=None) -> dict:
    return {"statusCode": status, "headers": cors_headers(event), "body": json.dumps(body)}


def err(status: int, message: str, detail=None, event=None) -> dict:
    payload = {"error": message}
    if detail is not None:
        payload["detail"] = detail
    return {"statusCode": status, "headers": cors_headers(event), "body": json.dumps(payload)}


def http_handler(fn):
    """Wrap a handler `fn(event) -> body` behind the HTTP API: JSON + CORS, the error
    envelope for UserError, and a generic 500 (stack trace in CloudWatch only)."""

    @functools.wraps(fn)
    def wrapper(event, context=None):
        try:
            return ok(fn(event), event=event)
        except UserError as e:
            return err(e.status, e.message, e.detail, event=event)
        except Exception:
            logger.exception("Unhandled error in %s", fn.__module__)
            return err(500, GENERIC_500, event=event)

    return wrapper


# --------------------------------------------------------------------------- ids, halls


def new_wedding_id() -> str:
    alphabet = string.ascii_lowercase + string.digits
    return "w_" + "".join(secrets.choice(alphabet) for _ in range(8))


def check_wedding_id(wedding_id) -> str:
    if not isinstance(wedding_id, str) or not _WEDDING_ID.match(wedding_id):
        raise NotFound(f"Wedding {wedding_id} not found.")
    return wedding_id


def hall_ids() -> list[str]:
    return sorted(p.stem for p in (DATA_DIR / "halls").glob("*.json"))


def load_hall(hall_id) -> dict:
    path = DATA_DIR / "halls" / f"{hall_id}.json"
    if not isinstance(hall_id, str) or not _HALL_ID.match(hall_id) or not path.is_file():
        raise BadRequest(f"Unknown hall '{hall_id}'")
    return json.loads(path.read_text(encoding="utf-8"))


def sample_csv_path() -> Path:
    return DATA_DIR / "sample_wedding.csv"


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# --------------------------------------------------------------------------- AWS clients

_clients: dict = {}


def _boto(kind: str, name: str):
    key = (kind, name)
    if key not in _clients:
        import boto3  # in the Lambda runtime; imported lazily so pure tests don't need it

        _clients[key] = getattr(boto3, kind)(name)
    return _clients[key]


def reset_clients() -> None:
    """Tests call this after switching AWS mocks."""
    _clients.clear()


def weddings_table():
    return _boto("resource", "dynamodb").Table(os.environ["WEDDINGS_TABLE"])


def plans_table():
    return _boto("resource", "dynamodb").Table(os.environ["PLANS_TABLE"])


def put_object(key: str, text: str, content_type: str = "application/json") -> None:
    _boto("client", "s3").put_object(
        Bucket=os.environ["BUCKET"], Key=key, Body=text.encode("utf-8"), ContentType=content_type
    )


# --------------------------------------------------------------------------- weddings


def get_wedding(wedding_id) -> dict:
    """The Weddings item with `guests` (normalised rows) decoded. 404 if unknown."""
    check_wedding_id(wedding_id)
    item = weddings_table().get_item(Key={"weddingId": wedding_id}).get("Item")
    if not item:
        raise NotFound(f"Wedding {wedding_id} not found.")
    item = dict(item)
    item["guests"] = json.loads(item["guestsJson"])
    return item


def put_wedding(wedding_id: str, hall_id: str, rows: list[dict], source: str, warnings) -> None:
    weddings_table().put_item(
        Item={
            "weddingId": wedding_id,
            "hallId": hall_id,
            "guestsJson": json.dumps(rows),
            "guestCount": len(rows),
            "source": source,
            "warningsJson": json.dumps(warnings or []),
            "createdAt": now_iso(),
        },
        ConditionExpression="attribute_not_exists(weddingId)",
    )


# --------------------------------------------------------------------------- plans


def latest_plan(wedding_id: str) -> dict | None:
    from boto3.dynamodb.conditions import Key

    res = plans_table().query(
        KeyConditionExpression=Key("weddingId").eq(wedding_id),
        ScanIndexForward=False,
        Limit=1,
    )
    items = res.get("Items") or []
    return json.loads(items[0]["planJson"]) if items else None


def get_plan_version(wedding_id: str, version: int) -> dict | None:
    item = plans_table().get_item(Key={"weddingId": wedding_id, "version": version}).get("Item")
    return json.loads(item["planJson"]) if item else None


def require_plan(wedding_id: str) -> dict:
    plan = latest_plan(wedding_id)
    if plan is None:
        get_wedding(wedding_id)  # 404 "Wedding … not found." beats "No plan yet."
        raise NotFound("No plan yet. Click Solve.")
    return plan


def _latest_version(wedding_id: str) -> int:
    plan = latest_plan(wedding_id)
    return int(plan["version"]) if plan else 0


PLAN_FIELDS = ("assignments", "locked", "score", "moved", "conflicts")


def save_plan(
    wedding_id: str,
    body: dict,
    reason: str,
    new_rows: list[dict] | None = None,
    base_version: int | None = None,
) -> dict:
    """Write `body` as the next plan version (conditional put).

    `base_version` is the version `body` was computed from. It is written as exactly
    base_version + 1: if someone saved in between, `body` is stale, so it is a 409
    and never a silent overwrite of their change. Without `base_version` (tests),
    the next free version is used, with one retry.

    With `new_rows` (RSVP), the plan and the grown guest list are written in one
    transaction so a plan never refers to guests the wedding doesn't have."""
    from botocore.exceptions import ClientError

    for _ in range(1 if base_version is not None else 2):
        base = base_version if base_version is not None else _latest_version(wedding_id)
        version = int(base) + 1
        plan = {"weddingId": wedding_id, "version": version}
        plan.update({k: body.get(k, [] if k != "score" else {}) for k in PLAN_FIELDS})
        item = {
            "weddingId": wedding_id,
            "version": version,
            "planJson": json.dumps(plan),
            "reason": reason,
            "createdAt": now_iso(),
        }
        try:
            if new_rows is None:
                plans_table().put_item(
                    Item=item, ConditionExpression="attribute_not_exists(version)"
                )
            else:
                _transact_plan_and_guests(wedding_id, item, new_rows)
            return plan
        except ClientError as e:
            code = e.response.get("Error", {}).get("Code")
            if code not in ("ConditionalCheckFailedException", "TransactionCanceledException"):
                raise
            logger.warning("Version clash on %s v%s, retrying", wedding_id, version)
    raise VersionConflict("Someone else changed this plan just now. Reload and try again.")


def _transact_plan_and_guests(wedding_id: str, plan_item: dict, rows: list[dict]) -> None:
    from boto3.dynamodb.types import TypeSerializer

    ser = TypeSerializer()
    client = _boto("client", "dynamodb")
    client.transact_write_items(
        TransactItems=[
            {
                "Put": {
                    "TableName": os.environ["PLANS_TABLE"],
                    "Item": {k: ser.serialize(v) for k, v in plan_item.items()},
                    "ConditionExpression": "attribute_not_exists(version)",
                }
            },
            {
                "Update": {
                    "TableName": os.environ["WEDDINGS_TABLE"],
                    "Key": {"weddingId": ser.serialize(wedding_id)},
                    "UpdateExpression": "SET guestsJson = :g, guestCount = :n",
                    "ConditionExpression": "attribute_exists(weddingId)",
                    "ExpressionAttributeValues": {
                        ":g": ser.serialize(json.dumps(rows)),
                        ":n": ser.serialize(len(rows)),
                    },
                }
            },
        ]
    )


def archive_plan_csv(plan: dict, rows: list[dict]) -> None:
    """Best effort: exports/{weddingId}/v{n}.csv. A failed archive never fails a save."""
    try:
        names = {r["guest_id"]: r["name"] for r in rows}
        buf = io.StringIO()
        out = csv.writer(buf, lineterminator="\n")
        out.writerow(["guest_id", "name", "table_id", "locked"])
        locked = set(plan.get("locked") or [])
        for gid, tid in sorted(plan["assignments"].items(), key=lambda kv: (kv[1], kv[0])):
            out.writerow([gid, names.get(gid, ""), tid, "yes" if gid in locked else "no"])
        key = f"exports/{plan['weddingId']}/v{plan['version']}.csv"
        put_object(key, buf.getvalue(), "text/csv")
    except Exception:
        logger.exception("Could not archive plan CSV")

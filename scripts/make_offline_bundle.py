"""Build the offline demo bundle (A-12) from the LIVE API.

    py scripts/make_offline_bundle.py [--api URL] [--hall lawn_tent] [--out PATH]

Creates the sample wedding, solves it, saves the wedding (before the late RSVP), adds the
late Sharma family, and collects explanations. Writes `frontend/src/mocks/offline_plan.json`
= {wedding, plan, rsvpPlan, explain}, which `?demo=offline` serves when AWS is unreachable.

`explain` holds one reason list per guest: from the first plan, except guests whose table
changed in the RSVP plan (the moved guests and the late family), whose reasons come from
the RSVP plan so "Moved from T.. to make room for the Sharma family" shows after the RSVP.

Standard library only. ~410 requests; the API allows 10/s, so this takes a minute or two.
"""

from __future__ import annotations

import argparse
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_API = "https://hnrvrtm7gg.execute-api.ap-southeast-2.amazonaws.com"


def call(api: str, method: str, path: str, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(5):
        req = urllib.request.Request(
            api + path, data=data, method=method, headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:  # throttled: back off and retry
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"{method} {path} -> {e.code}: {e.read().decode()[:300]}") from e
    raise RuntimeError(f"{method} {path}: still throttled")


def unwrap(res: dict) -> dict:
    """The Step Functions envelope from /solve and /rsvp -> the plan."""
    if "executionArn" in res:
        if res.get("status") != "SUCCEEDED":
            raise RuntimeError(
                f"workflow {res.get('status')}: {res.get('cause') or res.get('error')}"
            )
        return json.loads(res["output"]) if isinstance(res["output"], str) else res["output"]
    return res


def reasons(api: str, wid: str, gids: list[str]) -> dict[str, list[str]]:
    out = {}
    for i, gid in enumerate(gids, 1):
        out[gid] = call(api, "GET", f"/explain/{wid}/{gid}")["reasons"]
        if i % 50 == 0:
            print(f"  explained {i}/{len(gids)}")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default=DEFAULT_API)
    ap.add_argument("--hall", default="lawn_tent")
    ap.add_argument("--out", default=str(ROOT / "frontend" / "src" / "mocks" / "offline_plan.json"))
    a = ap.parse_args()
    api = a.api.rstrip("/")

    wid = call(api, "POST", "/weddings", {"hallId": a.hall, "sample": True})["weddingId"]
    print("wedding", wid)
    plan = unwrap(call(api, "POST", "/solve", {"weddingId": wid}))
    print(f"plan v{plan['version']}", plan["score"])
    wedding = call(api, "GET", f"/weddings/{wid}")  # before the RSVP adds the family
    explain = reasons(api, wid, sorted(plan["assignments"]))

    family = json.loads((ROOT / "data" / "late_family_sharma.json").read_text(encoding="utf-8"))
    rsvp = unwrap(call(api, "POST", "/rsvp", {"weddingId": wid, "guests": family["guests"]}))
    print(f"rsvp v{rsvp['version']}", rsvp["score"], "moved", rsvp["moved"])
    changed = sorted(g for g, t in rsvp["assignments"].items() if plan["assignments"].get(g) != t)
    explain.update(reasons(api, wid, changed))

    bundle = {"wedding": wedding, "plan": plan, "rsvpPlan": rsvp, "explain": explain}
    Path(a.out).write_text(
        json.dumps(bundle, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(f"wrote {a.out}: {len(wedding['guests'])} guests, {len(explain)} explanations")
    print("next: cd frontend; npx prettier --write src/mocks/offline_plan.json")


if __name__ == "__main__":
    main()

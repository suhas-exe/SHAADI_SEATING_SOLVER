"""The one place handlers get the solver from: lane B's `solver.api` (ADR-009).

The temporary placeholder solver was deleted at A-07, so a missing `solver` package now
fails at cold start instead of silently serving worse seating.
"""

import logging

import solver.api as api  # noqa: F401  (re-exported)

logger = logging.getLogger()
ENGINE = "solver.api"

logger.info("Seating engine: %s", ENGINE)


def hall(hall_dict: dict):
    return api.load_hall(hall_dict)


def guests(rows: list[dict]):
    """Normalised stored rows -> solver guest objects. Stored rows are already valid."""
    parsed, _warnings, errors = api.parse_guests(rows)
    if errors:
        raise RuntimeError(f"Stored guest list failed to parse: {errors[:3]}")
    return parsed


def locked_map(plan: dict | None) -> dict[str, str]:
    if not plan:
        return {}
    return {g: plan["assignments"][g] for g in plan.get("locked", []) if g in plan["assignments"]}

"""The one place handlers get the solver from.

Uses lane B's `solver.api` when it is in the package. Until it merges (B-06), falls back
to `handlers.placeholder_solver`, which has the same signatures and returns
contract-shaped results, so the API and deploy pipeline can be proven early (A-05).
Delete the placeholder once `solver.api` is merged and wired (A-07).
"""

import logging

logger = logging.getLogger()

try:
    # `import solver.api` (not `from solver import api`): with a solver/ folder but no api.py,
    # the `from` form raises ImportError and would skip the fallback below.
    import solver.api as api  # noqa: F401  (re-exported)

    ENGINE = "solver.api"
except ModuleNotFoundError as e:  # only "solver isn't there yet", never a bug inside it
    if e.name not in ("solver", "solver.api"):
        raise
    from handlers import placeholder_solver as api  # noqa: F401

    ENGINE = "placeholder"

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

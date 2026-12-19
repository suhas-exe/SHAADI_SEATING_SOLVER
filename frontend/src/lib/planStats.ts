import type { Guest, Hall, Plan } from "../api/types";
import { sideOf, tableSpacing } from "./hallGrid";
import { computeWarmth } from "./warmth";

/** Frozen penalties (contract §2, LANE_B_SOLVER.md §6). */
export const PENALTY = {
  familySplit: 10,
  elderlyCold: 20,
  wrongHalf: 2,
  moveCost: 15,
  maxMoves: 5,
} as const;

/** Blank family_group means a solo guest, as the server normalises it (SOLO_<id>). */
export const familyKey = (g: Guest): string =>
  g.family_group.trim().toUpperCase() || `SOLO_${g.guest_id}`;

export interface SoftBreakdown {
  family: number;
  elderly: number;
  sides: number;
  moves: number;
  total: number;
  elderlyCount: number;
  splitFamilies: number;
}

/**
 * The soft score split by rule, recomputed in the browser with the same formulas as
 * backend/solver/score.py. The move cost comes from `plan.moved`, as on the server:
 * a late-RSVP plan lists its moved guests and counts them; the next solve or pin
 * saves a version with `moved: []` and no move cost.
 */
export function softBreakdown(
  guests: Guest[],
  hall: Hall,
  plan: Plan,
): SoftBreakdown {
  const warmth = computeWarmth(hall);
  const tableX = new Map(hall.tables.map((t) => [t.id, t.x]));
  const famTables = new Map<string, Set<string>>();
  let elderly = 0;
  let sides = 0;
  const moves = PENALTY.moveCost * plan.moved.length;
  let elderlyCount = 0;
  for (const g of guests) {
    const t = plan.assignments[g.guest_id];
    if (!t) continue;
    const key = familyKey(g);
    if (!famTables.has(key)) famTables.set(key, new Set());
    famTables.get(key)!.add(t);
    if (g.age_group === "elderly") {
      elderlyCount++;
      elderly += PENALTY.elderlyCold * (1 - (warmth[t] ?? 0.5));
    }
    const x = tableX.get(t);
    if (x !== undefined && sideOf(hall, x) !== g.side)
      sides += PENALTY.wrongHalf;
  }
  let family = 0;
  let splitFamilies = 0;
  for (const used of famTables.values()) {
    if (used.size > 1) splitFamilies++;
    family += PENALTY.familySplit * Math.max(0, used.size - 1);
  }
  return {
    family,
    elderly,
    sides,
    moves,
    total: family + elderly + sides + moves,
    elderlyCount,
    splitFamilies,
  };
}

export interface HardRuleStats {
  overCapacity: number; // extra guests over seats, summed over tables
  keepApartPairs: number;
  keepApartBroken: number;
  closestPairTables: number | null; // tables apart for the closest kept-apart pair
  wheelchairUsers: number;
  wheelchairOk: number;
  children: number;
  childrenOk: number;
  unseated: number; // attending guests with no table
}

/** Counts behind the hard-rules checklist on the Solve tab. */
export function hardRuleStats(
  guests: Guest[],
  hall: Hall,
  plan: Plan,
): HardRuleStats {
  const tables = new Map(hall.tables.map((t) => [t.id, t]));
  const byId = new Map(guests.map((g) => [g.guest_id, g]));
  const counts = new Map<string, number>();
  for (const t of Object.values(plan.assignments)) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let overCapacity = 0;
  for (const [tid, n] of counts) {
    const seats = tables.get(tid)?.seats ?? 0;
    overCapacity += Math.max(0, n - seats);
  }

  const spacing = tableSpacing(hall);
  const seenPairs = new Set<string>();
  let keepApartPairs = 0;
  let keepApartBroken = 0;
  let closest: number | null = null;
  let wheelchairUsers = 0;
  let wheelchairOk = 0;
  let children = 0;
  let childrenOk = 0;
  let unseated = 0;

  for (const g of guests) {
    if (g.rsvp === "no") continue;
    const t = plan.assignments[g.guest_id];
    if (!t) {
      unseated++;
      continue;
    }
    for (const otherId of g.keep_apart_with.split(";").map((s) => s.trim())) {
      if (!otherId || !byId.has(otherId)) continue;
      const key = [g.guest_id, otherId].sort().join("|");
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      const ot = plan.assignments[otherId];
      if (!ot) continue;
      keepApartPairs++;
      if (ot === t) keepApartBroken++;
      const a = tables.get(t);
      const b = tables.get(ot);
      if (a && b) {
        const away = Math.round(Math.hypot(a.x - b.x, a.y - b.y) / spacing);
        closest = closest === null ? away : Math.min(closest, away);
      }
    }
    if (g.wheelchair === "yes") {
      wheelchairUsers++;
      if (tables.get(t)?.accessible) wheelchairOk++;
    }
    if (g.age_group === "child") {
      children++;
      const fam = familyKey(g);
      const hasAdult = guests.some(
        (o) =>
          o.guest_id !== g.guest_id &&
          familyKey(o) === fam &&
          o.age_group !== "child" &&
          plan.assignments[o.guest_id] === t,
      );
      if (hasAdult) childrenOk++;
    }
  }
  return {
    overCapacity,
    keepApartPairs,
    keepApartBroken,
    closestPairTables: closest,
    wheelchairUsers,
    wheelchairOk,
    children,
    childrenOk,
    unseated,
  };
}

/** Families of 2+ attending guests, for "31 / 60 families together". */
export function familyCount(guests: Guest[]): number {
  const sizes = new Map<string, number>();
  for (const g of guests) {
    if (g.rsvp === "no") continue;
    const k = familyKey(g);
    sizes.set(k, (sizes.get(k) ?? 0) + 1);
  }
  return [...sizes.values()].filter((n) => n >= 2).length;
}

export interface SeatingStats {
  seated: number;
  seats: number;
  emptySeats: number;
  averageFill: number; // 0..1 over all tables
}

export function seatingStats(hall: Hall, plan: Plan | null): SeatingStats {
  const seats = hall.tables.reduce((s, t) => s + t.seats, 0);
  const seated = plan ? Object.keys(plan.assignments).length : 0;
  return {
    seated,
    seats,
    emptySeats: Math.max(0, seats - seated),
    averageFill: seats ? seated / seats : 0,
  };
}

/** Unique keep-apart pairs among the guests, as guest objects. */
export function keepApartPairs(guests: Guest[]): [Guest, Guest][] {
  const byId = new Map(guests.map((g) => [g.guest_id, g]));
  const seen = new Set<string>();
  const out: [Guest, Guest][] = [];
  for (const g of guests) {
    for (const id of g.keep_apart_with.split(";").map((s) => s.trim())) {
      const other = byId.get(id);
      if (!other) continue;
      const key = [g.guest_id, id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([g, other]);
    }
  }
  return out;
}

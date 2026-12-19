import type { Hall, HallFeature, HallTable } from "../api/types";

/** A table placed on the row/column grid the hall templates are laid out on. */
export interface GridTable {
  table: HallTable;
  row: number; // 0 = nearest the stage
  col: number; // 0 = leftmost column
  rowLetter: string;
  side: "bride" | "groom";
}

export interface HallGrid {
  rows: number;
  cols: number;
  /** Columns left of the centre aisle (the bride's half). */
  brideCols: number;
  tables: GridTable[];
  /** Rows nearest each heater, with the side of the hall the heater is on. */
  heaterRows: { row: number; side: "left" | "right" | "centre" }[];
  byId: Map<string, GridTable>;
}

/** Distinct values, merging any closer than `tol` (hall JSON coordinates are exact). */
function levels(values: number[], tol = 12): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || v - out[out.length - 1] > tol) out.push(v);
  }
  return out;
}

function nearestIndex(levelsList: number[], v: number): number {
  let best = 0;
  for (let i = 1; i < levelsList.length; i++) {
    if (Math.abs(levelsList[i] - v) < Math.abs(levelsList[best] - v)) best = i;
  }
  return best;
}

export const rowLetter = (row: number): string =>
  row < 26 ? String.fromCharCode(65 + row) : `R${row + 1}`;

/** Bride on the left half (x < width / 2), groom on the right (OQ-5). */
export const sideOf = (hall: Hall, x: number): "bride" | "groom" =>
  x < hall.width / 2 ? "bride" : "groom";

export function hallGrid(hall: Hall): HallGrid {
  const ys = levels(hall.tables.map((t) => t.y));
  const xs = levels(hall.tables.map((t) => t.x));
  const tables = hall.tables.map((t) => {
    const row = nearestIndex(ys, t.y);
    return {
      table: t,
      row,
      col: nearestIndex(xs, t.x),
      rowLetter: rowLetter(row),
      side: sideOf(hall, t.x),
    };
  });
  const heaterRows = hall.features
    .filter((f: HallFeature) => f.type === "heater")
    .map((f) => ({
      row: nearestIndex(ys, f.y),
      side:
        Math.abs(f.x - hall.width / 2) < hall.width * 0.1
          ? ("centre" as const)
          : f.x < hall.width / 2
            ? ("left" as const)
            : ("right" as const),
    }));
  return {
    rows: ys.length,
    cols: xs.length,
    brideCols: xs.filter((x) => x < hall.width / 2).length,
    tables,
    heaterRows,
    byId: new Map(tables.map((g) => [g.table.id, g])),
  };
}

/** Median nearest-neighbour distance between tables: one "table away" (as in hall.py). */
export function tableSpacing(hall: Hall): number {
  const ts = hall.tables;
  if (ts.length < 2) return 100;
  const nearest = ts
    .map((a) =>
      Math.min(
        ...ts
          .filter((b) => b !== a)
          .map((b) => Math.hypot(a.x - b.x, a.y - b.y)),
      ),
    )
    .sort((a, b) => a - b);
  const mid = Math.floor(nearest.length / 2);
  const s =
    nearest.length % 2 ? nearest[mid] : (nearest[mid - 1] + nearest[mid]) / 2;
  return s || 100;
}

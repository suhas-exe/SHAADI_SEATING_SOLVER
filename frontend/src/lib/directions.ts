import type { Hall } from "../api/types";
import { hallGrid, tableSpacing } from "./hallGrid";

export interface Directions {
  rowLetter: string;
  side: "bride" | "groom";
  nearHeater: boolean;
  /** "Row C · Bride side · next to the heater" */
  summary: string;
  steps: string[];
}

const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];
const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}th`;
const NUMBER_WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];
const count = (n: number, noun: string) =>
  `${NUMBER_WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Plain walking directions from the entrance to a table, from the hall geometry:
 * the stage is at the top (row A), the door at the bottom.
 */
export function directionsTo(hall: Hall, tableId: string): Directions | null {
  const grid = hallGrid(hall);
  const placed = grid.byId.get(tableId);
  if (!placed) return null;
  const { table } = placed;

  const heaters = hall.features.filter((f) => f.type === "heater");
  const spacing = tableSpacing(hall);
  const nearHeater = heaters.some(
    (h) => Math.hypot(h.x - table.x, h.y - table.y) <= spacing * 1.25,
  );

  const door = hall.features.find((f) => f.type === "door");
  const aisle = door && table.x >= door.x ? "right" : "left";
  // Rows between the entrance (bottom) and this table's row.
  const rowsPassed = grid.rows - 1 - placed.row;
  const sameSide = grid.tables
    .filter((g) => g.row === placed.row && g.side === placed.side)
    .sort((a, b) => (placed.side === "bride" ? b.col - a.col : a.col - b.col)); // counted from the centre aisle outwards
  const fromAisle = sameSide.findIndex((g) => g.table.id === tableId) + 1;

  const sideText = placed.side === "bride" ? "Bride side" : "Groom side";
  const summary = [
    `Row ${placed.rowLetter}`,
    sideText,
    ...(nearHeater ? ["next to the heater"] : []),
  ].join(" · ");

  const steps = [
    `Come in through the entrance and keep to the ${aisle} aisle.`,
    rowsPassed === 0
      ? "Your row is the first one in front of you."
      : `Walk towards the stage, past ${count(rowsPassed, "row")}.`,
    `Your table is the ${ordinal(fromAisle)} one in row ${placed.rowLetter} from the centre aisle, on the ${placed.side}'s side${nearHeater ? ", by the heater" : ""}.`,
  ];
  return {
    rowLetter: placed.rowLetter,
    side: placed.side,
    nearHeater,
    summary,
    steps,
  };
}

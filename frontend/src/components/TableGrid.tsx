import { useMemo, useState, type CSSProperties } from "react";
import type { Guest, Hall, Plan } from "../api/types";
import { hallGrid } from "../lib/hallGrid";
import { computeWarmth } from "../lib/warmth";
import { Divider } from "../theme/Ornaments";

export type SeatState = "seated" | "empty" | "selected" | "moved" | "late";

interface TableGridProps {
  hall: Hall;
  plan?: Plan | null;
  guests?: Guest[];
  /** "full" = the planner map; "mini" = seat page; "tiny" = hall template preview. */
  size?: "full" | "mini" | "tiny";
  selectedTableId?: string | null;
  selectedGuestId?: string | null;
  movedIds?: Set<string>;
  lateIds?: Set<string>;
  pulseTableIds?: Set<string>;
  airflow?: boolean;
  onSelectTable?: (tableId: string) => void;
  onDropGuest?: (guestId: string, tableId: string) => void;
}

/** Cream (warm) to pale blue (cold), as a card background. */
function tint(w: number): string {
  const warm = [246, 214, 172];
  const cold = [205, 220, 236];
  const c = cold.map((v, i) => Math.round(v + (warm[i] - v) * w));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function TableGrid({
  hall,
  plan,
  guests = [],
  size = "full",
  selectedTableId,
  selectedGuestId,
  movedIds,
  lateIds,
  pulseTableIds,
  airflow = true,
  onSelectTable,
  onDropGuest,
}: TableGridProps) {
  const grid = useMemo(() => hallGrid(hall), [hall]);
  const warmth = useMemo(() => computeWarmth(hall), [hall]);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const seatsByTable = useMemo(() => {
    const out = new Map<string, string[]>();
    if (!plan) return out;
    const order = new Map(guests.map((g, i) => [g.guest_id, i]));
    for (const [gid, tid] of Object.entries(plan.assignments)) {
      if (!out.has(tid)) out.set(tid, []);
      out.get(tid)!.push(gid);
    }
    for (const list of out.values()) {
      list.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    }
    return out;
  }, [plan, guests]);

  const aisleCol = grid.brideCols + 2; // column 1 holds the row letters
  const lastCol = grid.cols + 3;
  const gridStyle: CSSProperties = {
    gridTemplateColumns: `auto repeat(${grid.brideCols}, minmax(0, 1fr)) var(--aisle) repeat(${grid.cols - grid.brideCols}, minmax(0, 1fr)) auto`,
  };
  const heater = (row: number, side: "left" | "right" | "centre") =>
    grid.heaterRows.some((h) => h.row === row && h.side === side);

  const seatState = (gid: string | undefined): SeatState => {
    if (!gid) return "empty";
    if (gid === selectedGuestId) return "selected";
    if (lateIds?.has(gid)) return "late";
    if (movedIds?.has(gid)) return "moved";
    return "seated";
  };

  return (
    <div className={`table-grid size-${size}${airflow ? " airflow-on" : ""}`}>
      {size !== "tiny" && (
        <div className="grid-stage">
          <Divider className="grid-stage-ornament" />
          <span>Stage{size === "full" ? " · mandap this way" : ""}</span>
        </div>
      )}
      {size === "full" && (
        <div className="grid-sides" style={gridStyle}>
          <span style={{ gridColumn: `2 / ${aisleCol}` }}>Bride side</span>
          <span style={{ gridColumn: `${aisleCol + 1} / ${lastCol}` }}>
            Groom side
          </span>
        </div>
      )}
      <div className="grid-body" style={gridStyle}>
        {Array.from({ length: grid.rows }, (_, row) => (
          <RowLabels
            key={`r${row}`}
            row={row}
            letter={grid.tables.find((t) => t.row === row)?.rowLetter ?? ""}
            lastCol={lastCol}
            aisleCol={aisleCol}
            heaterLeft={heater(row, "left")}
            heaterRight={heater(row, "right")}
            heaterCentre={heater(row, "centre")}
            show={size !== "tiny"}
          />
        ))}
        {grid.tables.map(({ table, row, col }) => {
          const ids = seatsByTable.get(table.id) ?? [];
          const taken = ids.length;
          const w = warmth[table.id] ?? 0.5;
          const isSelected = table.id === selectedTableId;
          const over = taken > table.seats;
          const style: CSSProperties = {
            gridRow: row + 1,
            gridColumn: col < grid.brideCols ? col + 2 : col + 3,
            ...(airflow ? { background: tint(w) } : {}),
          };
          const classes = [
            "table-card",
            isSelected ? "is-selected" : "",
            pulseTableIds?.has(table.id) ? "is-pulsing" : "",
            dragOver === table.id ? "is-drop" : "",
            over ? "is-over" : "",
            w >= 0.75 ? "is-warm" : w <= 0.25 ? "is-cold" : "",
          ].join(" ");
          const label = `Table ${table.id}, ${taken} of ${table.seats} seats taken${table.accessible ? ", wheelchair accessible" : ""}, warmth ${w.toFixed(2)}`;
          const body = (
            <>
              <span className="table-card-head">
                <span className="table-id">
                  {table.id}
                  {table.accessible && <WheelchairIcon />}
                </span>
                {size !== "tiny" && plan && (
                  <span className="table-count">
                    {taken}/{table.seats}
                  </span>
                )}
              </span>
              {size === "full" && (
                <span className="seat-squares" data-seats={table.seats}>
                  {Array.from(
                    { length: Math.max(table.seats, taken) },
                    (_, i) => (
                      <span
                        key={i}
                        className={`seat seat-${seatState(ids[i])}`}
                      />
                    ),
                  )}
                </span>
              )}
            </>
          );
          return onSelectTable ? (
            <button
              key={table.id}
              type="button"
              className={classes}
              style={style}
              aria-label={label}
              aria-pressed={isSelected}
              onClick={() => onSelectTable(table.id)}
              onDragOver={(e) => {
                if (!onDropGuest) return;
                e.preventDefault();
                setDragOver(table.id);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => {
                if (!onDropGuest) return;
                e.preventDefault();
                setDragOver(null);
                const gid = e.dataTransfer.getData("text/plain");
                if (gid) onDropGuest(gid, table.id);
              }}
            >
              {body}
            </button>
          ) : (
            <div
              key={table.id}
              className={classes}
              style={style}
              role="img"
              aria-label={label}
            >
              {body}
            </div>
          );
        })}
      </div>
      {size !== "tiny" && (
        <div className="grid-entrance">
          <span className="entrance-pill">
            Entrance{size === "full" ? " · cold draught" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

interface RowLabelsProps {
  row: number;
  letter: string;
  lastCol: number;
  aisleCol: number;
  heaterLeft: boolean;
  heaterRight: boolean;
  heaterCentre: boolean;
  show: boolean;
}

function RowLabels({
  row,
  letter,
  lastCol,
  aisleCol,
  heaterLeft,
  heaterRight,
  heaterCentre,
  show,
}: RowLabelsProps) {
  if (!show) return null;
  return (
    <>
      <span className="row-label" style={{ gridRow: row + 1, gridColumn: 1 }}>
        {heaterLeft && <HeaterIcon />}
        {letter}
      </span>
      {heaterCentre && (
        <span
          className="row-label aisle-heater"
          style={{ gridRow: row + 1, gridColumn: aisleCol }}
        >
          <HeaterIcon />
        </span>
      )}
      <span
        className="row-label"
        style={{ gridRow: row + 1, gridColumn: lastCol }}
      >
        {letter}
        {heaterRight && <HeaterIcon />}
      </span>
    </>
  );
}

/** Line-drawn wheelchair mark (the emoji renders as a coloured box on some systems). */
export function WheelchairIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      className="acc-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="4" r="1.6" fill="currentColor" stroke="none" />
        <path d="M11 7v6h6l2 5" />
        <path d="M11 10h5" />
        <path d="M8 11.5a5.5 5.5 0 1 0 7.5 6" />
      </g>
    </svg>
  );
}

function HeaterIcon() {
  return (
    <span className="heater-icon" title="Heater" aria-label="Heater">
      <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
        <path
          d="M10 2c1 3 4 4.5 4 8.5A4 4 0 0 1 6 10.5C6 8 8 7 8 5c1.2 1 2 2 2 3.5C11 7 11 4.5 10 2Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

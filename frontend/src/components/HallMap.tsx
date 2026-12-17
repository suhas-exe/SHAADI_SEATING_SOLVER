import { useMemo, useState } from "react";
import type { Guest, Hall, Plan } from "../api/types";
import { computeWarmth, warmthColor } from "../lib/warmth";

export interface HallMapProps {
  hall: Hall;
  plan?: Plan | null;
  guests?: Guest[];
  selectedTableId?: string | null;
  highlightedTableId?: string | null;
  movedTableIds?: Set<string>;
  pulseMoved?: boolean;
  onSelectTable?: (tableId: string) => void;
  onDropGuestOnTable?: (guestId: string, tableId: string) => void;
  compact?: boolean;
}

export function HallMap({
  hall,
  plan,
  guests,
  selectedTableId,
  highlightedTableId,
  movedTableIds,
  pulseMoved = false,
  onSelectTable,
  onDropGuestOnTable,
  compact = false,
}: HallMapProps) {
  const [hoveredTableId, setHoveredTableId] = useState<string | null>(null);
  const [dragOverTableId, setDragOverTableId] = useState<string | null>(null);

  const warmth = useMemo(() => computeWarmth(hall), [hall]);

  const { countsByTable, guestsByTable, lockedTables } = useMemo(() => {
    const counts: Record<string, number> = {};
    const names: Record<string, string[]> = {};
    const locked = new Set<string>();
    if (!plan) {
      return {
        countsByTable: counts,
        guestsByTable: names,
        lockedTables: locked,
      };
    }
    const guestById = new Map((guests ?? []).map((g) => [g.guest_id, g]));
    const lockedSet = new Set(plan.locked);
    for (const [guestId, tableId] of Object.entries(plan.assignments)) {
      counts[tableId] = (counts[tableId] ?? 0) + 1;
      if (lockedSet.has(guestId)) locked.add(tableId);
      const guest = guestById.get(guestId);
      if (guest) {
        if (!names[tableId]) names[tableId] = [];
        names[tableId].push(guest.name);
      }
    }
    return {
      countsByTable: counts,
      guestsByTable: names,
      lockedTables: locked,
    };
  }, [plan, guests]);

  const hoveredTable = hoveredTableId
    ? hall.tables.find((t) => t.id === hoveredTableId)
    : undefined;

  return (
    <div className={compact ? "hall-map-compact" : "hall-map-wrap"}>
      <svg
        viewBox={`0 0 ${hall.width} ${hall.height}`}
        className="hall-map-svg"
        role="img"
        aria-label={`${hall.name} seating map`}
      >
        <defs>
          <radialGradient
            id={`heaterGlow-${hall.id}`}
            cx="50%"
            cy="50%"
            r="50%"
          >
            <stop offset="0%" stopColor="rgba(249, 115, 22, 0.32)" />
            <stop offset="100%" stopColor="rgba(249, 115, 22, 0)" />
          </radialGradient>
        </defs>

        {/* Hall background */}
        <rect
          x={2}
          y={2}
          width={hall.width - 4}
          height={hall.height - 4}
          rx={16}
          fill="#fffdf9"
          stroke="#e5dccb"
          strokeWidth={3}
        />

        {/* Bride / Groom half divider */}
        {!compact && (
          <g opacity={0.65}>
            <line
              x1={hall.width / 2}
              y1={75}
              x2={hall.width / 2}
              y2={hall.height - 40}
              stroke="#d6cbb8"
              strokeWidth={1.5}
              strokeDasharray="6 6"
            />
            <text
              x={hall.width * 0.25}
              y={hall.height - 16}
              textAnchor="middle"
              fontSize={13}
              fill="#7c6f60"
              fontWeight={600}
            >
              Bride side
            </text>
            <text
              x={hall.width * 0.75}
              y={hall.height - 16}
              textAnchor="middle"
              fontSize={13}
              fill="#7c6f60"
              fontWeight={600}
            >
              Groom side
            </text>
          </g>
        )}

        {/* Hall features */}
        {hall.features.map((f, idx) => {
          if (f.type === "stage") {
            return (
              <g key={`feat-${idx}`} transform={`translate(${f.x}, ${f.y})`}>
                <rect
                  x={-95}
                  y={-18}
                  width={190}
                  height={34}
                  rx={10}
                  fill="#7c2d12"
                />
                <text
                  y={5}
                  textAnchor="middle"
                  fill="#fef3c7"
                  fontSize={compact ? 16 : 14}
                  fontWeight={700}
                >
                  STAGE
                </text>
              </g>
            );
          }
          if (f.type === "heater") {
            return (
              <g key={`feat-${idx}`} transform={`translate(${f.x}, ${f.y})`}>
                <circle
                  r={compact ? 42 : 55}
                  fill={`url(#heaterGlow-${hall.id})`}
                />
                <circle
                  r={compact ? 14 : 16}
                  fill="#ea580c"
                  stroke="#fff"
                  strokeWidth={2}
                />
                <text
                  y={5}
                  textAnchor="middle"
                  fontSize={compact ? 13 : 14}
                  fill="#fff"
                >
                  🔥
                </text>
                {!compact && (
                  <text
                    y={30}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={600}
                    fill="#9a3412"
                  >
                    Heater
                  </text>
                )}
              </g>
            );
          }
          if (f.type === "door") {
            return (
              <g key={`feat-${idx}`} transform={`translate(${f.x}, ${f.y})`}>
                <rect
                  x={-34}
                  y={-13}
                  width={68}
                  height={26}
                  rx={6}
                  fill="#1d4ed8"
                />
                <text
                  y={4}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#fff"
                >
                  DOOR
                </text>
              </g>
            );
          }
          return (
            <g key={`feat-${idx}`} transform={`translate(${f.x}, ${f.y})`}>
              <rect
                x={-26}
                y={-12}
                width={52}
                height={24}
                rx={5}
                fill="#15803d"
              />
              <text
                y={4}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill="#fff"
              >
                EXIT
              </text>
            </g>
          );
        })}

        {/* Tables */}
        {hall.tables.map((t) => {
          const w = warmth[t.id] ?? 0.5;
          const r = t.seats >= 10 ? 26 : 21;
          const taken = countsByTable[t.id] ?? 0;
          const isSelected = selectedTableId === t.id;
          const isHighlighted = highlightedTableId === t.id;
          const isMoved = movedTableIds?.has(t.id) ?? false;
          const isDragOver = dragOverTableId === t.id;
          const hasLocked = lockedTables.has(t.id);
          const namesAtTable = guestsByTable[t.id] ?? [];

          const tooltipParts = [
            `${t.id} (${taken}/${t.seats} seats)`,
            `Warmth ${w.toFixed(2)}`,
          ];
          if (t.accessible) tooltipParts.push("Wheelchair accessible");
          if (hasLocked) tooltipParts.push("Has pinned guest");
          if (namesAtTable.length > 0) {
            tooltipParts.push(namesAtTable.join(", "));
          }

          return (
            <g
              key={t.id}
              transform={`translate(${t.x}, ${t.y})`}
              className={[
                "hall-table",
                onSelectTable ? "hall-table-clickable" : "",
                isMoved && pulseMoved ? "hall-table-pulse" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={onSelectTable ? () => onSelectTable(t.id) : undefined}
              onMouseEnter={compact ? undefined : () => setHoveredTableId(t.id)}
              onMouseLeave={
                compact
                  ? undefined
                  : () =>
                      setHoveredTableId((cur) => (cur === t.id ? null : cur))
              }
              onDragOver={
                onDropGuestOnTable
                  ? (e) => {
                      e.preventDefault();
                      setDragOverTableId(t.id);
                    }
                  : undefined
              }
              onDragLeave={
                onDropGuestOnTable
                  ? () =>
                      setDragOverTableId((cur) => (cur === t.id ? null : cur))
                  : undefined
              }
              onDrop={
                onDropGuestOnTable
                  ? (e) => {
                      e.preventDefault();
                      setDragOverTableId(null);
                      const guestId = e.dataTransfer.getData("text/plain");
                      if (guestId) {
                        onDropGuestOnTable(guestId, t.id);
                      }
                    }
                  : undefined
              }
            >
              <title>{tooltipParts.join(" · ")}</title>

              {/* Outer highlight rings */}
              {(isSelected || isHighlighted || isMoved || isDragOver) && (
                <circle
                  r={r + 6}
                  fill="none"
                  stroke={
                    isDragOver
                      ? "#16a34a"
                      : isHighlighted
                        ? "#111827"
                        : isMoved
                          ? "#dc2626"
                          : "#1d4ed8"
                  }
                  strokeWidth={isHighlighted || isMoved ? 3.5 : 3}
                  strokeDasharray={
                    isMoved && !isHighlighted ? "5 3" : undefined
                  }
                />
              )}

              <circle
                r={r}
                fill={warmthColor(w)}
                stroke={
                  isSelected || isHighlighted ? "#111827" : "rgba(0,0,0,0.28)"
                }
                strokeWidth={isSelected || isHighlighted ? 2.5 : 1.5}
              />

              {!compact && (
                <>
                  <text
                    y={plan ? -2 : 4}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={700}
                    fill="#111827"
                  >
                    {t.id}
                  </text>
                  {plan && (
                    <text
                      y={12}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={600}
                      fill="#1f2937"
                    >
                      {taken}/{t.seats}
                    </text>
                  )}
                  {t.accessible && (
                    <g transform={`translate(${r - 3}, ${-r + 3})`}>
                      <circle
                        r={8}
                        fill="#1d4ed8"
                        stroke="#fff"
                        strokeWidth={1.5}
                      />
                      <text
                        y={3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fill="#fff"
                      >
                        ♿
                      </text>
                    </g>
                  )}
                  {hasLocked && (
                    <g transform={`translate(${-r + 3}, ${-r + 3})`}>
                      <circle
                        r={8}
                        fill="#fef3c7"
                        stroke="#92400e"
                        strokeWidth={1.5}
                      />
                      <text y={3.5} textAnchor="middle" fontSize={9.5}>
                        📌
                      </text>
                    </g>
                  )}
                </>
              )}
            </g>
          );
        })}
      </svg>

      {!compact && (
        <div className="hall-hover-bar" aria-live="polite">
          {hoveredTable ? (
            <>
              <strong>{hoveredTable.id}</strong> ·{" "}
              {plan
                ? `${countsByTable[hoveredTable.id] ?? 0}/${hoveredTable.seats} seats`
                : `${hoveredTable.seats} seats`}{" "}
              · Warmth {(warmth[hoveredTable.id] ?? 0.5).toFixed(2)}
              {hoveredTable.accessible ? " · ♿ Accessible" : ""}
              {guestsByTable[hoveredTable.id]?.length
                ? ` · ${guestsByTable[hoveredTable.id].join(", ")}`
                : ""}
            </>
          ) : (
            <span className="muted">
              Hover any table to see numeric warmth
              {guests ? " and seated guests" : ""}.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

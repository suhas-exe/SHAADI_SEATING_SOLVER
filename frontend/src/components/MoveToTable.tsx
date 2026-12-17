import { useState } from "react";
import type { Guest, Hall, Plan } from "../api/types";
import { checkMove } from "../lib/rules";

interface MoveToTableProps {
  guest: Guest;
  guests: Guest[];
  hall: Hall;
  plan: Plan;
  busy: boolean;
  onMove: (targetTableId: string) => Promise<void>;
}

export function MoveToTable({
  guest,
  guests,
  hall,
  plan,
  busy,
  onMove,
}: MoveToTableProps) {
  const currentTable = plan.assignments[guest.guest_id] ?? "";
  const [targetTableId, setTargetTableId] = useState<string>(currentTable);
  const [localWarnings, setLocalWarnings] = useState<string[]>([]);

  const counts: Record<string, number> = {};
  for (const tid of Object.values(plan.assignments)) {
    counts[tid] = (counts[tid] ?? 0) + 1;
  }

  function handleTargetChange(nextTableId: string) {
    setTargetTableId(nextTableId);
    if (!nextTableId || nextTableId === currentTable) {
      setLocalWarnings([]);
      return;
    }
    setLocalWarnings(checkMove(guest, nextTableId, guests, hall, plan));
  }

  async function handleConfirmMove() {
    if (!targetTableId || targetTableId === currentTable) return;
    const warnings = checkMove(guest, targetTableId, guests, hall, plan);
    setLocalWarnings(warnings);
    if (warnings.length > 0) return;
    await onMove(targetTableId);
  }

  return (
    <div className="move-to-table">
      <label className="field-label" htmlFor="move-table-select">
        Move to table (or drag chip onto map)
      </label>
      <div className="row-gap">
        <select
          id="move-table-select"
          className="input"
          value={targetTableId}
          disabled={busy}
          onChange={(e) => handleTargetChange(e.target.value)}
        >
          {hall.tables.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id} ({counts[t.id] ?? 0}/{t.seats}
              {t.accessible ? ", ♿" : ""})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={
            busy ||
            !targetTableId ||
            targetTableId === currentTable ||
            localWarnings.length > 0
          }
          onClick={handleConfirmMove}
        >
          Move & Pin
        </button>
      </div>
      {localWarnings.length > 0 && (
        <ul className="warning-list" role="alert">
          {localWarnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

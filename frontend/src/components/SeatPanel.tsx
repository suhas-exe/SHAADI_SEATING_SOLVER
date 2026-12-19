import type { Explain, Guest, Hall, Plan } from "../api/types";
import { hallGrid } from "../lib/hallGrid";
import { GoldCard } from "./ui/Cards";
import { MoveToTable } from "./MoveToTable";

interface SeatPanelProps {
  hall: Hall;
  guests: Guest[];
  plan: Plan | null;
  selectedTableId: string | null;
  guest: Guest | null;
  explainData: Explain | null;
  explainLoading: boolean;
  lockBusy: boolean;
  lockError: string | null;
  onSelectGuest: (guestId: string) => void;
  onToggleLock: (guestId: string, tableId: string | null) => void;
  onMoveGuest: (guestId: string, tableId: string) => Promise<boolean>;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Selected seat": the table's guests, then one guest's reasons, pin and move. */
export function SeatPanel({
  hall,
  guests,
  plan,
  selectedTableId,
  guest,
  explainData,
  explainLoading,
  lockBusy,
  lockError,
  onSelectGuest,
  onToggleLock,
  onMoveGuest,
}: SeatPanelProps) {
  const grid = hallGrid(hall);
  const atTable =
    selectedTableId && plan
      ? guests.filter((g) => plan.assignments[g.guest_id] === selectedTableId)
      : [];
  const tableId = guest && plan ? plan.assignments[guest.guest_id] : undefined;
  const placed = tableId ? grid.byId.get(tableId) : undefined;
  const isLocked = Boolean(guest && plan?.locked.includes(guest.guest_id));
  const table = selectedTableId
    ? hall.tables.find((t) => t.id === selectedTableId)
    : undefined;

  return (
    <GoldCard className="seat-panel" ornate={false}>
      <p className="eyebrow">{guest ? "Selected seat" : "Selected table"}</p>
      {!guest && !selectedTableId && (
        <p className="muted">
          Click a table on the map or search for a guest to see why they sit
          there, pin them, or move them.
        </p>
      )}

      {guest && (
        <>
          <h3
            draggable={Boolean(plan)}
            onDragStart={(e) =>
              e.dataTransfer.setData("text/plain", guest.guest_id)
            }
            title={plan ? "Drag onto a table to move" : undefined}
          >
            {guest.name}
          </h3>
          <p className="muted">
            {tableId
              ? `Table ${tableId} · Row ${placed?.rowLetter ?? "?"} · ${titleCase(placed?.side ?? guest.side)} side`
              : "Not seated yet"}
          </p>
          <div className="chip-row">
            <span className="chip">{titleCase(guest.side)} side</span>
            <span className="chip">{titleCase(guest.age_group)}</span>
            {guest.wheelchair === "yes" && (
              <span className="chip">♿ Wheelchair</span>
            )}
            {guest.rsvp === "late" && <span className="chip">Late RSVP</span>}
            {isLocked && <span className="chip is-active">📌 Pinned</span>}
          </div>

          {plan && tableId && (
            <>
              <h4>Why this seat</h4>
              {explainLoading ? (
                <p className="muted small">Loading reasons…</p>
              ) : explainData && explainData.guestId === guest.guest_id ? (
                <ul className="reasons-list">
                  {explainData.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No explanation available.</p>
              )}

              <div className="panel-section">
                <div
                  className="row-gap"
                  style={{ justifyContent: "space-between" }}
                >
                  <h4 style={{ margin: 0 }}>Pin or move</h4>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={lockBusy}
                    onClick={() =>
                      onToggleLock(guest.guest_id, isLocked ? null : tableId)
                    }
                  >
                    {isLocked ? "Unpin" : "Pin here"}
                  </button>
                </div>
                <MoveToTable
                  key={`${guest.guest_id}-${tableId}`}
                  guest={guest}
                  guests={guests}
                  hall={hall}
                  plan={plan}
                  busy={lockBusy}
                  onMove={async (t) => {
                    await onMoveGuest(guest.guest_id, t);
                  }}
                />
              </div>
            </>
          )}
          {lockError && (
            <p className="error-text" role="alert">
              {lockError}
            </p>
          )}
        </>
      )}

      {table && plan && (
        <div className={guest ? "panel-section" : ""}>
          <h4>
            Table {table.id} · {atTable.length}/{table.seats}
            {table.accessible ? " · ♿ accessible" : ""}
          </h4>
          {atTable.length === 0 ? (
            <p className="muted small">Nobody sits here yet.</p>
          ) : (
            <div className="chip-row">
              {atTable.map((g) => (
                <button
                  key={g.guest_id}
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/plain", g.guest_id)
                  }
                  className={`chip${guest?.guest_id === g.guest_id ? " is-active" : ""}`}
                  onClick={() => onSelectGuest(g.guest_id)}
                >
                  {g.name}
                  {plan.locked.includes(g.guest_id) ? " 📌" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </GoldCard>
  );
}

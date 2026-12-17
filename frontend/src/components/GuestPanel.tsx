import type { Explain, Guest, Hall, Plan } from "../api/types";
import { MoveToTable } from "./MoveToTable";

interface GuestPanelProps {
  guest: Guest | null;
  selectedTableId: string | null;
  guests: Guest[];
  hall: Hall;
  plan: Plan | null;
  explainData: Explain | null;
  explainLoading: boolean;
  lockBusy: boolean;
  lockError: string | null;
  onSelectGuest: (guestId: string) => void;
  onToggleLock: (guestId: string, tableId: string | null) => Promise<void>;
  onMoveGuest: (guestId: string, tableId: string) => Promise<void>;
}

export function GuestPanel({
  guest,
  selectedTableId,
  guests,
  hall,
  plan,
  explainData,
  explainLoading,
  lockBusy,
  lockError,
  onSelectGuest,
  onToggleLock,
  onMoveGuest,
}: GuestPanelProps) {
  const tableGuests =
    selectedTableId && plan
      ? guests.filter((g) => plan.assignments[g.guest_id] === selectedTableId)
      : [];

  const currentTableId =
    guest && plan ? plan.assignments[guest.guest_id] : undefined;
  const isLocked = guest && plan ? plan.locked.includes(guest.guest_id) : false;

  return (
    <div className="card guest-panel">
      {selectedTableId && plan && (
        <div className="table-roster">
          <div className="table-roster-header">
            <strong>Table {selectedTableId}</strong>
            <span className="muted small">{tableGuests.length} seated</span>
          </div>
          {tableGuests.length === 0 ? (
            <p className="muted small">
              No guests seated at {selectedTableId}.
            </p>
          ) : (
            <div className="chip-list">
              {tableGuests.map((tg) => (
                <button
                  key={tg.guest_id}
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/plain", tg.guest_id)
                  }
                  className={`chip ${guest?.guest_id === tg.guest_id ? "chip-active" : ""}`}
                  onClick={() => onSelectGuest(tg.guest_id)}
                >
                  {tg.name}
                  {plan.locked.includes(tg.guest_id) ? " 📌" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!guest ? (
        <p className="muted">
          Select a guest from the list or click a table on the map to see why
          they sit there, pin them, or move them.
        </p>
      ) : (
        <div className="guest-details">
          <div className="guest-details-head">
            <div>
              <h4
                draggable={Boolean(plan)}
                onDragStart={(e) =>
                  e.dataTransfer.setData("text/plain", guest.guest_id)
                }
                title={
                  plan ? "Drag onto a table on the map to move" : undefined
                }
                className="guest-draggable-title"
              >
                {guest.name} {isLocked ? "📌" : ""}
              </h4>
              <p className="muted small">
                {guest.guest_id} · {guest.family_group} · {guest.side} ·{" "}
                {guest.age_group}
                {guest.wheelchair === "yes" ? " · ♿ wheelchair" : ""}
                {currentTableId ? ` · Table ${currentTableId}` : ""}
              </p>
            </div>

            {plan && currentTableId && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={lockBusy}
                onClick={() =>
                  onToggleLock(guest.guest_id, isLocked ? null : currentTableId)
                }
              >
                {isLocked ? "Unpin" : "Pin here"}
              </button>
            )}
          </div>

          {plan && (
            <div className="reasons-box">
              <h5>Why this seat</h5>
              {explainLoading ? (
                <p className="muted small">Loading seat reasons…</p>
              ) : explainData && explainData.guestId === guest.guest_id ? (
                <ul className="reasons-list">
                  {explainData.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No explanation available yet.</p>
              )}
            </div>
          )}

          {plan && (
            <MoveToTable
              key={`${guest.guest_id}-${currentTableId ?? ""}`}
              guest={guest}
              guests={guests}
              hall={hall}
              plan={plan}
              busy={lockBusy}
              onMove={(tableId) => onMoveGuest(guest.guest_id, tableId)}
            />
          )}

          {lockError && (
            <p className="error-text" role="alert">
              {lockError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

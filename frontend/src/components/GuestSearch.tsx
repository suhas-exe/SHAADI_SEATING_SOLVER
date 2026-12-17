import type { Guest, Plan } from "../api/types";

interface GuestSearchProps {
  guests: Guest[];
  plan: Plan | null;
  query: string;
  onQueryChange: (value: string) => void;
  selectedGuestId: string | null;
  onSelectGuest: (guestId: string) => void;
}

export function GuestSearch({
  guests,
  plan,
  query,
  onQueryChange,
  selectedGuestId,
  onSelectGuest,
}: GuestSearchProps) {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? guests.filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.family_group.toLowerCase().includes(q) ||
          g.guest_id.toLowerCase().includes(q),
      )
    : guests;
  const shown = filtered.slice(0, 12);
  const lockedSet = new Set(plan?.locked ?? []);

  return (
    <div className="guest-search">
      <label className="field-label" htmlFor="guest-search-input">
        Find a guest
      </label>
      <input
        id="guest-search-input"
        type="search"
        className="input"
        placeholder="Search by name, family, or ID (e.g. Kamla, Verma)…"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
      />
      <ul className="guest-list">
        {shown.map((g) => {
          const tableId = plan?.assignments[g.guest_id];
          const isSelected = selectedGuestId === g.guest_id;
          const isLocked = lockedSet.has(g.guest_id);
          return (
            <li key={g.guest_id}>
              <button
                type="button"
                className={`guest-item ${isSelected ? "guest-item-active" : ""}`}
                onClick={() => onSelectGuest(g.guest_id)}
                draggable={Boolean(plan)}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", g.guest_id);
                }}
              >
                <span className="guest-item-name">
                  {g.name}
                  {g.wheelchair === "yes" ? " ♿" : ""}
                  {isLocked ? " 📌" : ""}
                </span>
                <span className="guest-item-meta">
                  {g.family_group}
                  {tableId ? ` · ${tableId}` : ""}
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="muted small">No guests match "{query}".</li>
        )}
        {filtered.length > shown.length && (
          <li className="muted small">
            Showing {shown.length} of {filtered.length} matching guests — type
            more to narrow.
          </li>
        )}
      </ul>
    </div>
  );
}

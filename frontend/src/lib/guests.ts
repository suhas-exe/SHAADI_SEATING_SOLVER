import type { Guest, GuestRow } from "../api/types";

/** Normalised guests back to CSV-shaped rows, to re-create a wedding (new hall or rule). */
export function guestsToRows(guests: Guest[]): GuestRow[] {
  return guests.map((g) => ({
    guest_id: g.guest_id,
    name: g.name,
    family_group: g.family_group.startsWith("SOLO_") ? "" : g.family_group,
    side: g.side,
    age_group: g.age_group,
    wheelchair: g.wheelchair,
    keep_apart_with: g.keep_apart_with,
    rsvp: g.rsvp,
  }));
}

/** Adds a keep-apart pair to both guests (idempotent). */
export function withKeepApart(
  rows: GuestRow[],
  a: string,
  b: string,
): GuestRow[] {
  const add = (list: string, id: string) => {
    const ids = list
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    return ids.includes(id) ? ids.join(";") : [...ids, id].join(";");
  };
  return rows.map((r) =>
    r.guest_id === a
      ? { ...r, keep_apart_with: add(r.keep_apart_with, b) }
      : r.guest_id === b
        ? { ...r, keep_apart_with: add(r.keep_apart_with, a) }
        : r,
  );
}

/** "SHARMA_9" -> "Sharma" (as explain.py words it). */
export function familyName(familyGroup: string): string {
  const base = familyGroup.replace(/_\d+$/, "").replace(/_/g, " ").trim();
  if (!base || base.startsWith("SOLO")) return "";
  return base.charAt(0) + base.slice(1).toLowerCase();
}

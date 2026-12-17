import type { Guest, Hall, Plan } from "../api/types";

function parseKeepApartIds(raw: string): string[] {
  return raw
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isFamilyAdult(guest: Guest): boolean {
  return guest.age_group === "adult" || guest.age_group === "elderly";
}

/**
 * Check all 4 hard rules locally before moving guest `guest` to `targetTableId`.
 * Returns a list of plain-English warning messages; empty array means OK.
 */
export function checkMove(
  guest: Guest,
  targetTableId: string,
  guests: Guest[],
  hall: Hall,
  plan: Plan,
): string[] {
  const warnings: string[] = [];
  const targetTable = hall.tables.find((t) => t.id === targetTableId);
  if (!targetTable) {
    return [`Table ${targetTableId} does not exist in this hall.`];
  }

  const guestsById = new Map(guests.map((g) => [g.guest_id, g]));
  const seatedAtTarget = guests.filter(
    (g) =>
      g.guest_id !== guest.guest_id &&
      plan.assignments[g.guest_id] === targetTableId,
  );

  // 1. Capacity: guests at target (not counting moved guest) >= seats
  if (seatedAtTarget.length >= targetTable.seats) {
    warnings.push(
      `${targetTable.id} is full (${seatedAtTarget.length}/${targetTable.seats}).`,
    );
  }

  // 2. Wheelchair: wheelchair user cannot sit at non-accessible table
  if (guest.wheelchair === "yes" && !targetTable.accessible) {
    warnings.push(`${targetTable.id} isn't wheelchair accessible.`);
  }

  // 3. Keep apart: bidirectional check
  const guestKeepApart = new Set(parseKeepApartIds(guest.keep_apart_with));
  for (const other of seatedAtTarget) {
    const otherKeepApart = new Set(parseKeepApartIds(other.keep_apart_with));
    if (
      guestKeepApart.has(other.guest_id) ||
      otherKeepApart.has(guest.guest_id)
    ) {
      warnings.push(
        `${guest.name} must be kept apart from ${other.name} (at ${targetTable.id}).`,
      );
    }
  }

  // 4a. Child moving to target table must have a family adult/elderly there
  if (guest.age_group === "child") {
    const hasFamilyAdultAtTarget = seatedAtTarget.some(
      (other) =>
        other.family_group === guest.family_group && isFamilyAdult(other),
    );
    if (!hasFamilyAdultAtTarget) {
      warnings.push(
        `${guest.name} would be without an adult from the ${guest.family_group} family.`,
      );
    }
  }

  // 4b. Last adult/elderly leaving old table where a child of the same family stays
  const oldTableId = plan.assignments[guest.guest_id];
  if (oldTableId && oldTableId !== targetTableId && isFamilyAdult(guest)) {
    const remainingAtOld = guests.filter(
      (g) =>
        g.guest_id !== guest.guest_id &&
        plan.assignments[g.guest_id] === oldTableId &&
        g.family_group === guest.family_group,
    );
    const remainingChildren = remainingAtOld.filter(
      (g) => g.age_group === "child",
    );
    const remainingAdults = remainingAtOld.filter(isFamilyAdult);
    if (remainingChildren.length > 0 && remainingAdults.length === 0) {
      const childNames = remainingChildren
        .map((c) => c.name || guestsById.get(c.guest_id)?.name || c.guest_id)
        .join(", ");
      warnings.push(
        `${childNames} would be without an adult from the ${guest.family_group} family.`,
      );
    }
  }

  return warnings;
}

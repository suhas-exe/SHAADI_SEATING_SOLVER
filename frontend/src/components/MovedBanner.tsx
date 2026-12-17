import type { Guest, Plan } from "../api/types";

interface MovedBannerProps {
  plan: Plan;
  guests: Guest[];
}

export function MovedBanner({ plan, guests }: MovedBannerProps) {
  if (plan.moved.length === 0) return null;

  const guestMap = new Map(guests.map((g) => [g.guest_id, g]));
  const movedDetails = plan.moved.map((id) => {
    const g = guestMap.get(id);
    const tableId = plan.assignments[id];
    return g
      ? `${g.name}${tableId ? ` (→ ${tableId})` : ""}`
      : `${id}${tableId ? ` (→ ${tableId})` : ""}`;
  });

  const n = plan.moved.length;
  const rulesText =
    plan.score.hardBreaks === 0
      ? "all rules met"
      : `${plan.score.hardBreaks} rule(s) broken`;

  return (
    <div className="banner banner-moved" role="status">
      <strong>
        {n} {n === 1 ? "guest" : "guests"} moved, {rulesText}
      </strong>
      <p className="small">Moved: {movedDetails.join(", ")}</p>
    </div>
  );
}

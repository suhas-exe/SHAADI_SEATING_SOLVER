import { useEffect, useMemo, useState } from "react";
import type { Guest, Hall } from "../api/types";
import { LateFamilyForm } from "../components/LateFamilyForm";
import { GoldCard, PageHeader } from "../components/ui/Cards";
import { tabPath } from "../components/ui/TopNav";
import { familyName } from "../lib/guests";
import { hallGrid } from "../lib/hallGrid";
import { PENALTY } from "../lib/planStats";
import type { RsvpResult, WeddingState } from "../state/useWedding";

interface LateRsvpProps {
  ctx: WeddingState;
  onNavigate: (path: string) => void;
}

export function LateRsvp({ ctx, onNavigate }: LateRsvpProps) {
  const { wedding, plan, hall, weddingId, rsvpResult } = ctx;
  const guests = useMemo(() => wedding?.guests ?? [], [wedding]);

  return (
    <main className="page">
      <PageHeader
        eyebrow="Late RSVP"
        title="A family said yes at the last minute"
        subtitle={`Empty seats are filled first. At most ${PENALTY.maxMoves} people already seated are moved, and only when the rules need it.`}
        actions={
          rsvpResult ? (
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => onNavigate(tabPath(weddingId, "map"))}
            >
              See it on the hall map
            </button>
          ) : undefined
        }
      />
      <div className="layout-rsvp">
        <LateFamilyForm
          existingGuests={guests}
          busy={ctx.busy === "rsvp"}
          onSubmit={ctx.submitRsvp}
        />
        <div className="stack">
          {ctx.actionError && (
            <div className="banner banner-conflict" role="alert">
              {ctx.actionError}
            </div>
          )}
          {rsvpResult && plan ? (
            <RsvpOutcome
              key={`${rsvpResult.after.version}-${rsvpResult.newGuestIds.join()}`}
              result={rsvpResult}
              guests={guests}
              hall={hall}
              explainGuest={ctx.explainGuest}
            />
          ) : (
            <GoldCard title="Tables that changed">
              <p className="muted">
                Add the family on the left. The solver keeps the family together
                where it can, fills empty seats first, and moves at most{" "}
                {PENALTY.maxMoves} guests who are already seated. Every moved
                guest is listed here with the reason.
              </p>
            </GoldCard>
          )}
        </div>
      </div>
    </main>
  );
}

interface RsvpOutcomeProps {
  result: RsvpResult;
  guests: Guest[];
  hall: Hall;
  explainGuest: WeddingState["explainGuest"];
}

function RsvpOutcome({ result, guests, hall, explainGuest }: RsvpOutcomeProps) {
  const { before, after, newGuestIds } = result;
  const byId = useMemo(
    () => new Map(guests.map((g) => [g.guest_id, g])),
    [guests],
  );
  const grid = useMemo(() => hallGrid(hall), [hall]);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const capConflict = after.conflicts.find((c) => c.rule === "rsvp_move_cap");
  const seatedNew = newGuestIds.filter((id) => after.assignments[id]);
  const moved = after.moved;
  const newGuests = newGuestIds
    .map((id) => byId.get(id))
    .filter(Boolean) as Guest[];
  const fam = familyName(newGuests[0]?.family_group ?? "") || "Late";

  useEffect(() => {
    let active = true;
    Promise.all(
      moved.map(async (id) => [id, await explainGuest(id)] as const),
    ).then((pairs) => {
      if (!active) return;
      const out: Record<string, string> = {};
      for (const [id, ex] of pairs) {
        const line =
          ex?.reasons.find((r) => r.startsWith("Moved from")) ?? ex?.reasons[0];
        if (line) out[id] = line;
      }
      setReasons(out);
    });
    return () => {
      active = false;
    };
  }, [moved, explainGuest]);

  const changed = useMemo(() => {
    const ids = new Set<string>();
    for (const id of seatedNew) ids.add(after.assignments[id]);
    for (const id of moved) {
      if (before.assignments[id]) ids.add(before.assignments[id]);
      if (after.assignments[id]) ids.add(after.assignments[id]);
    }
    return [...ids].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [after, before, moved, seatedNew]);

  if (capConflict) {
    return (
      <div className="banner banner-conflict" role="alert">
        <strong>{capConflict.message}</strong>
        <span>Suggested fix: {capConflict.suggestedFix}</span>
        <span className="small">
          The plan is unchanged and the family was not saved.
        </span>
      </div>
    );
  }

  const newSet = new Set(newGuestIds);
  const movedSet = new Set(moved);
  const clean = after.score.hardBreaks === 0;

  return (
    <>
      <div className="banner banner-success" role="status">
        <span aria-hidden="true">✓</span>
        {fam} family ({seatedNew.length}) added. {moved.length}{" "}
        {moved.length === 1 ? "guest" : "guests"} moved.{" "}
        {clean
          ? "All rules still met."
          : `${after.score.hardBreaks} rules broken.`}
      </div>

      <GoldCard
        title="Tables that changed"
        aside={
          <span className="row-gap small">
            <Swatch cls="seat-late" label="New" />
            <Swatch cls="seat-moved" label="Moved in" />
            <Swatch cls="seat-seated" label="Seated" />
            <Swatch cls="seat-empty" label="Empty" />
          </span>
        }
      >
        <div className="changed-tables">
          {changed.map((tid) => {
            const table = hall.tables.find((t) => t.id === tid);
            const rank = (gid: string) =>
              newSet.has(gid) ? 0 : movedSet.has(gid) ? 1 : 2;
            const at = Object.entries(after.assignments)
              .filter(([, t]) => t === tid)
              .map(([gid]) => gid)
              .sort((a, b) => rank(a) - rank(b));
            const newHere = at.filter((g) => newSet.has(g)).length;
            const movedIn = at.filter((g) => movedSet.has(g)).length;
            const movedOut = moved.filter(
              (g) =>
                before.assignments[g] === tid && after.assignments[g] !== tid,
            ).length;
            const seats = table?.seats ?? at.length;
            const caption = [
              newHere ? `${newHere} of the ${fam} family` : "",
              movedIn ? `${movedIn} moved in` : "",
              movedOut ? `${movedOut} moved out` : "",
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <div key={tid} className="inner-card changed-table">
                <div className="table-card-head">
                  <span>
                    {tid} · Row {grid.byId.get(tid)?.rowLetter ?? "?"}
                    {table?.accessible ? " · ♿" : ""}
                  </span>
                  <span>
                    {at.length}/{seats}
                  </span>
                </div>
                <div className="seat-squares" data-seats={seats}>
                  {Array.from(
                    { length: Math.max(seats, at.length) },
                    (_, i) => {
                      const gid = at[i];
                      const cls = !gid
                        ? "seat-empty"
                        : newSet.has(gid)
                          ? "seat-late"
                          : movedSet.has(gid)
                            ? "seat-moved"
                            : "seat-seated";
                      return <span key={i} className={`seat ${cls}`} />;
                    },
                  )}
                </div>
                <span className="muted small">{caption}</span>
              </div>
            );
          })}
        </div>
      </GoldCard>

      <GoldCard title="Who moved, and why">
        {moved.length === 0 ? (
          <p className="muted">
            Nobody moved: the family fitted into empty seats.
          </p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table moves-table">
              <tbody>
                {moved.map((id) => (
                  <tr key={id}>
                    <td>{byId.get(id)?.name ?? id}</td>
                    <td className="move-arrow">
                      {before.assignments[id] ?? "?"} →{" "}
                      {after.assignments[id] ?? "?"}
                    </td>
                    <td>{reasons[id] ?? "…"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="score-line" style={{ marginTop: "1rem" }}>
          Score {before.score.soft.toFixed(1)} → {after.score.soft.toFixed(1)} ·
          move cost {PENALTY.moveCost * moved.length} ({moved.length} ×{" "}
          {PENALTY.moveCost}) · {PENALTY.maxMoves - moved.length} of{" "}
          {PENALTY.maxMoves} moves left unused
        </p>
      </GoldCard>
    </>
  );
}

function Swatch({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="legend-item">
      <span className={`seat ${cls}`} style={{ width: 14, height: 14 }} />
      {label}
    </span>
  );
}

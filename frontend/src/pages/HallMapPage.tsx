import { useMemo, useState } from "react";
import type { Explain } from "../api/types";
import { ConflictList } from "../components/ConflictList";
import { EditableTitle } from "../components/EditableTitle";
import { GuestSearch } from "../components/GuestSearch";
import { MapLegend } from "../components/MapLegend";
import { SeatPanel } from "../components/SeatPanel";
import { TableGrid } from "../components/TableGrid";
import {
  GoldCard,
  PageHeader,
  StatCard,
  StatRow,
} from "../components/ui/Cards";
import { tabPath } from "../components/ui/TopNav";
import { getCoupleTitle } from "../lib/coupleTitle";
import { familyCount, seatingStats } from "../lib/planStats";
import type { WeddingState } from "../state/useWedding";

interface HallMapPageProps {
  ctx: WeddingState;
  onNavigate: (path: string) => void;
}

export function HallMapPage({ ctx, onNavigate }: HallMapPageProps) {
  const { wedding, plan, hall, weddingId } = ctx;
  const guests = useMemo(() => wedding?.guests ?? [], [wedding]);
  const [title, setTitle] = useState(() => getCoupleTitle(weddingId));
  const [airflow, setAirflow] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedGuestId, setSelectedGuestId] = useState<string | null>(null);
  const [explainData, setExplainData] = useState<Explain | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);

  const stats = seatingStats(hall, plan);
  const families = useMemo(() => familyCount(guests), [guests]);
  const movedIds = useMemo(() => new Set(plan?.moved ?? []), [plan]);
  // Teal seats: the family added by the late RSVP in this session.
  const lateIds = useMemo(
    () => new Set(ctx.rsvpResult?.newGuestIds ?? []),
    [ctx.rsvpResult],
  );
  // After a late RSVP, the tables that changed pulse when the map opens.
  const pulseTableIds = useMemo(() => {
    const ids = new Set<string>();
    const r = ctx.rsvpResult;
    if (!r || !plan) return ids;
    for (const gid of [...r.after.moved, ...r.newGuestIds]) {
      const t = plan.assignments[gid];
      if (t) ids.add(t);
    }
    return ids;
  }, [ctx.rsvpResult, plan]);

  const selectedGuest = selectedGuestId
    ? (guests.find((g) => g.guest_id === selectedGuestId) ?? null)
    : null;

  async function selectGuest(guestId: string) {
    setSelectedGuestId(guestId);
    ctx.clearErrors();
    const t = plan?.assignments[guestId];
    if (t) setSelectedTableId(t);
    if (!plan) return;
    setExplainLoading(true);
    const res = await ctx.explainGuest(guestId);
    setExplainData(res);
    setExplainLoading(false);
  }

  async function moveGuest(guestId: string, tableId: string) {
    setSelectedGuestId(guestId);
    const ok = await ctx.moveGuest(guestId, tableId);
    if (ok) {
      setSelectedTableId(tableId);
      setExplainData(await ctx.explainGuest(guestId));
    }
    return ok;
  }

  async function toggleLock(guestId: string, tableId: string | null) {
    await ctx.toggleLock(guestId, tableId);
  }

  const hardBreaks = plan?.score.hardBreaks ?? 0;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Hall map"
        title={
          <EditableTitle
            weddingId={weddingId}
            title={title}
            onChange={setTitle}
          />
        }
        subtitle={
          <>
            {hall.name} · {hall.tables.length} tables · {stats.seats} seats
          </>
        }
        actions={
          <button
            type="button"
            className="btn btn-cta"
            disabled={!plan}
            onClick={() => onNavigate(tabPath(weddingId, "rsvp"))}
          >
            Add late RSVP
          </button>
        }
      />

      <StatRow>
        <StatCard
          label="Guests seated"
          value={stats.seated}
          note={`${stats.emptySeats} empty seats of ${stats.seats}`}
        />
        <StatCard
          label="Hard rules broken"
          value={plan ? hardBreaks : "–"}
          tone={plan ? (hardBreaks === 0 ? "good" : "bad") : "default"}
          note="Capacity, keep-apart, wheelchair, kids with a parent"
        />
        <StatCard
          label="Average table fill"
          value={`${Math.round(stats.averageFill * 100)}%`}
          note={`Across ${hall.tables.length} tables`}
        />
        <StatCard
          label="Families together"
          value={plan ? `${plan.score.familiesTogether} / ${families}` : "–"}
          note="Families of 2 or more at one table"
        />
      </StatRow>

      {ctx.actionError && (
        <div className="banner banner-conflict" role="alert">
          {ctx.actionError}
        </div>
      )}
      {plan && <ConflictList conflicts={plan.conflicts} />}

      <div className="layout-2">
        <GoldCard className="map-card">
          <div className="map-toolbar">
            <h2>Hall map</h2>
            <button
              type="button"
              className="btn btn-sm toggle-btn"
              aria-pressed={airflow}
              onClick={() => setAirflow((a) => !a)}
              title="Show warm and cold zones"
            >
              ≋ Airflow
            </button>
          </div>
          {!plan && (
            <div className="banner banner-info">
              No plan yet. The map shows the empty hall.
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => onNavigate(tabPath(weddingId, "solve"))}
              >
                Go to Solve
              </button>
            </div>
          )}
          <div className="map-scroll">
            <TableGrid
              hall={hall}
              plan={plan}
              guests={guests}
              selectedTableId={selectedTableId}
              selectedGuestId={selectedGuestId}
              movedIds={movedIds}
              lateIds={lateIds}
              pulseTableIds={pulseTableIds}
              airflow={airflow}
              onSelectTable={(t) => {
                setSelectedTableId(t);
                ctx.clearErrors();
              }}
              onDropGuest={moveGuest}
            />
          </div>
        </GoldCard>

        <div className="stack">
          <GoldCard ornate={false}>
            <GuestSearch
              guests={guests}
              plan={plan}
              query={query}
              onQueryChange={setQuery}
              selectedGuestId={selectedGuestId}
              onSelectGuest={selectGuest}
            />
          </GoldCard>
          <SeatPanel
            hall={hall}
            guests={guests}
            plan={plan}
            selectedTableId={selectedTableId}
            guest={selectedGuest}
            explainData={explainData}
            explainLoading={explainLoading}
            lockBusy={ctx.busy === "lock"}
            lockError={ctx.lockError}
            onSelectGuest={selectGuest}
            onToggleLock={toggleLock}
            onMoveGuest={moveGuest}
          />
          <MapLegend />
        </div>
      </div>
    </main>
  );
}

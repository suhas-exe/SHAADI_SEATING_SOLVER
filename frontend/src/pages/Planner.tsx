import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  explain,
  getPlan,
  getWedding,
  lock,
  rsvp,
  solve,
} from "../api/client";
import type { Explain, GuestRow, Plan, WeddingFull } from "../api/types";
import { ConflictList } from "../components/ConflictList";
import { GuestPanel } from "../components/GuestPanel";
import { GuestSearch } from "../components/GuestSearch";
import { HallMap } from "../components/HallMap";
import { Legend } from "../components/Legend";
import { MovedBanner } from "../components/MovedBanner";
import { QrCard } from "../components/QrCard";
import { RsvpForm } from "../components/RsvpForm";
import { ScoreCard } from "../components/ScoreCard";
import { downloadExportCsv } from "../lib/csv";
import { getHallById, getHalls } from "../lib/halls";
import { checkMove } from "../lib/rules";

interface PlannerProps {
  weddingId: string;
  onNavigate: (path: string) => void;
}

export function Planner({ weddingId, onNavigate }: PlannerProps) {
  const [wedding, setWedding] = useState<WeddingFull | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [solving, setSolving] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedGuestId, setSelectedGuestId] = useState<string | null>(null);
  const [explainData, setExplainData] = useState<Explain | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [pulseMoved, setPulseMoved] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  const triggerMovedPulse = useCallback(() => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setPulseMoved(true);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulseMoved(false);
      pulseTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      getWedding(weddingId),
      getPlan(weddingId).catch((err) => {
        if (
          err instanceof ApiError &&
          (err.status === 404 || err.message.toLowerCase().includes("no plan"))
        ) {
          return null;
        }
        throw err;
      }),
    ])
      .then(([w, p]) => {
        if (!active) return;
        setWedding(w);
        setPlan(p);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Failed to load wedding.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [weddingId]);

  const hall = useMemo(() => {
    if (!wedding) return getHalls()[0];
    return getHallById(wedding.hallId) ?? getHalls()[0];
  }, [wedding]);

  const selectedGuest = useMemo(() => {
    if (!wedding || !selectedGuestId) return null;
    return wedding.guests.find((g) => g.guest_id === selectedGuestId) ?? null;
  }, [wedding, selectedGuestId]);

  const movedTableIds = useMemo(() => {
    const ids = new Set<string>();
    if (!plan) return ids;
    for (const gid of plan.moved) {
      const tid = plan.assignments[gid];
      if (tid) ids.add(tid);
    }
    return ids;
  }, [plan]);

  const highlightedTableId =
    selectedGuest && plan
      ? (plan.assignments[selectedGuest.guest_id] ?? null)
      : null;

  const handleSelectGuest = useCallback(
    async (guestId: string) => {
      setSelectedGuestId(guestId);
      setLockError(null);
      if (!plan) {
        setExplainData(null);
        return;
      }
      const tid = plan.assignments[guestId];
      if (tid) setSelectedTableId(tid);
      setExplainLoading(true);
      try {
        const res = await explain(weddingId, guestId);
        setExplainData(res);
      } catch {
        setExplainData(null);
      } finally {
        setExplainLoading(false);
      }
    },
    [plan, weddingId],
  );

  async function handleSolve() {
    setSolving(true);
    setActionError(null);
    setLockError(null);
    try {
      const nextPlan = await solve(weddingId);
      setPlan(nextPlan);
      if (selectedGuestId) {
        const res = await explain(weddingId, selectedGuestId).catch(() => null);
        setExplainData(res);
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not solve seating plan.",
      );
    } finally {
      setSolving(false);
    }
  }

  async function handleRsvpSubmit(rows: GuestRow[]) {
    setRsvpBusy(true);
    setActionError(null);
    setLockError(null);
    try {
      const nextPlan = await rsvp(weddingId, rows);
      const updatedWedding = await getWedding(weddingId);
      setWedding(updatedWedding);
      setPlan(nextPlan);
      if (nextPlan.moved.length > 0) {
        triggerMovedPulse();
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Failed to add late RSVP.",
      );
    } finally {
      setRsvpBusy(false);
    }
  }

  async function handleToggleLock(guestId: string, tableId: string | null) {
    setLockBusy(true);
    setLockError(null);
    try {
      const nextPlan = await lock(weddingId, guestId, tableId);
      setPlan(nextPlan);
      const res = await explain(weddingId, guestId).catch(() => null);
      setExplainData(res);
    } catch (err) {
      setLockError(
        err instanceof ApiError ? err.message : "Could not update pin.",
      );
    } finally {
      setLockBusy(false);
    }
  }

  async function handleMoveGuest(guestId: string, targetTableId: string) {
    if (!wedding || !plan) return;
    const guest = wedding.guests.find((g) => g.guest_id === guestId);
    if (!guest) return;

    setSelectedGuestId(guestId);
    const warnings = checkMove(
      guest,
      targetTableId,
      wedding.guests,
      hall,
      plan,
    );
    if (warnings.length > 0) {
      setLockError(warnings.join(" "));
      return;
    }

    setLockBusy(true);
    setLockError(null);
    try {
      const nextPlan = await lock(weddingId, guestId, targetTableId);
      setPlan(nextPlan);
      setSelectedTableId(targetTableId);
      const res = await explain(weddingId, guestId).catch(() => null);
      setExplainData(res);
    } catch (err) {
      setLockError(
        err instanceof ApiError ? err.message : "Could not move guest.",
      );
    } finally {
      setLockBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="container">
        <div className="card">Loading wedding {weddingId}…</div>
      </main>
    );
  }

  if (loadError || !wedding) {
    return (
      <main className="container">
        <div className="card banner-conflict" role="alert">
          <strong>{loadError ?? "Wedding not found."}</strong>
          <div style={{ marginTop: "0.75rem" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate("/")}
            >
              Back to Home
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="container planner-page">
      <div className="planner-topbar">
        <div>
          <h1>{hall.name}</h1>
          <p className="muted small">
            Wedding <code>{wedding.weddingId}</code> · {wedding.guests.length}{" "}
            guests
            {plan ? ` · Plan v${plan.version}` : " · No plan yet"}
          </p>
        </div>

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={solving}
            onClick={handleSolve}
          >
            {solving
              ? `Seating ${wedding.guests.length} guests…`
              : plan
                ? "Re-solve"
                : "Solve"}
          </button>
          {plan && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => downloadExportCsv(wedding.guests, plan)}
            >
              Export CSV
            </button>
          )}
        </div>
      </div>

      {solving && (
        <div className="banner banner-info" role="status">
          <span className="spinner" aria-hidden="true" />
          Seating {wedding.guests.length} guests…
        </div>
      )}

      {actionError && (
        <div className="banner banner-conflict" role="alert">
          {actionError}
        </div>
      )}

      {plan && <MovedBanner plan={plan} guests={wedding.guests} />}
      {plan && <ConflictList conflicts={plan.conflicts} />}

      <div className="planner-layout">
        <section className="planner-map-col">
          <div className="card map-card">
            <HallMap
              hall={hall}
              plan={plan}
              guests={wedding.guests}
              selectedTableId={selectedTableId}
              highlightedTableId={highlightedTableId}
              movedTableIds={movedTableIds}
              pulseMoved={pulseMoved}
              onSelectTable={(tid) => {
                setSelectedTableId(tid);
                setLockError(null);
              }}
              onDropGuestOnTable={handleMoveGuest}
            />
            <Legend />
          </div>
        </section>

        <aside className="planner-side-col">
          {plan ? (
            <ScoreCard plan={plan} guests={wedding.guests} />
          ) : (
            <div className="card">
              <h3>Ready to seat</h3>
              <p className="muted small">
                Click <strong>Solve</strong> to assign all{" "}
                {wedding.guests.length} guests across {hall.tables.length}{" "}
                tables.
              </p>
            </div>
          )}

          <div className="card">
            <GuestSearch
              guests={wedding.guests}
              plan={plan}
              query={searchQuery}
              onQueryChange={setSearchQuery}
              selectedGuestId={selectedGuestId}
              onSelectGuest={handleSelectGuest}
            />
          </div>

          <GuestPanel
            guest={selectedGuest}
            selectedTableId={selectedTableId}
            guests={wedding.guests}
            hall={hall}
            plan={plan}
            explainData={explainData}
            explainLoading={explainLoading}
            lockBusy={lockBusy}
            lockError={lockError}
            onSelectGuest={handleSelectGuest}
            onToggleLock={handleToggleLock}
            onMoveGuest={handleMoveGuest}
          />

          {plan && (
            <RsvpForm
              existingGuests={wedding.guests}
              busy={rsvpBusy}
              onSubmit={handleRsvpSubmit}
            />
          )}

          <QrCard
            weddingId={wedding.weddingId}
            hallId={hall.id}
            onNavigate={onNavigate}
          />
        </aside>
      </div>
    </main>
  );
}

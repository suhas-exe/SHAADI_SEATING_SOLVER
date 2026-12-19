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
import type { Explain, GuestRow, Hall, Plan, WeddingFull } from "../api/types";
import { getHallById, getHalls } from "../lib/halls";
import { checkMove } from "../lib/rules";

export interface SolveRun {
  ms: number;
  at: Date;
}

export interface RsvpResult {
  before: Plan;
  after: Plan;
  newGuestIds: string[];
}

export type Busy = "solve" | "rsvp" | "lock" | null;

export interface WeddingState {
  weddingId: string;
  wedding: WeddingFull | null;
  hall: Hall;
  plan: Plan | null;
  loading: boolean;
  loadError: string | null;
  busy: Busy;
  actionError: string | null;
  lockError: string | null;
  lastRun: SolveRun | null;
  rsvpResult: RsvpResult | null;
  runSolve: () => Promise<Plan | null>;
  submitRsvp: (rows: GuestRow[]) => Promise<Plan | null>;
  toggleLock: (guestId: string, tableId: string | null) => Promise<void>;
  moveGuest: (guestId: string, tableId: string) => Promise<boolean>;
  explainGuest: (guestId: string) => Promise<Explain | null>;
  clearErrors: () => void;
}

const message = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

/** Loads one wedding and its latest plan, and holds every action the tabs share. */
export function useWedding(weddingId: string): WeddingState {
  const [wedding, setWedding] = useState<WeddingFull | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<SolveRun | null>(null);
  const [rsvpResult, setRsvpResult] = useState<RsvpResult | null>(null);
  // Explanations depend on the plan, so the cache is keyed by plan version.
  const explainCache = useRef(new Map<string, Explain>());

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
        if (active) setLoadError(message(err, "Failed to load wedding."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [weddingId]);

  const hall = useMemo(
    () => (wedding && getHallById(wedding.hallId)) || getHalls()[0],
    [wedding],
  );

  const runSolve = useCallback(async () => {
    setBusy("solve");
    setActionError(null);
    setLockError(null);
    const start = performance.now();
    try {
      const next = await solve(weddingId);
      setLastRun({ ms: performance.now() - start, at: new Date() });
      setPlan(next);
      setRsvpResult(null);
      return next;
    } catch (err) {
      setActionError(message(err, "Could not solve the seating plan."));
      return null;
    } finally {
      setBusy(null);
    }
  }, [weddingId]);

  const submitRsvp = useCallback(
    async (rows: GuestRow[]) => {
      if (!plan) return null;
      setBusy("rsvp");
      setActionError(null);
      setLockError(null);
      const before = plan;
      try {
        const after = await rsvp(weddingId, rows);
        setWedding(await getWedding(weddingId));
        setPlan(after);
        setRsvpResult({
          before,
          after,
          newGuestIds: rows.map((r) => r.guest_id),
        });
        return after;
      } catch (err) {
        setActionError(message(err, "Failed to add the late RSVP."));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [plan, weddingId],
  );

  const toggleLock = useCallback(
    async (guestId: string, tableId: string | null) => {
      setBusy("lock");
      setLockError(null);
      try {
        setPlan(await lock(weddingId, guestId, tableId));
      } catch (err) {
        setLockError(message(err, "Could not update the pin."));
      } finally {
        setBusy(null);
      }
    },
    [weddingId],
  );

  const moveGuest = useCallback(
    async (guestId: string, tableId: string) => {
      if (!wedding || !plan) return false;
      const guest = wedding.guests.find((g) => g.guest_id === guestId);
      if (!guest) return false;
      // Warn before any API call (FE-09).
      const warnings = checkMove(guest, tableId, wedding.guests, hall, plan);
      if (warnings.length > 0) {
        setLockError(warnings.join(" "));
        return false;
      }
      setBusy("lock");
      setLockError(null);
      try {
        setPlan(await lock(weddingId, guestId, tableId));
        return true;
      } catch (err) {
        setLockError(message(err, "Could not move the guest."));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [hall, plan, wedding, weddingId],
  );

  const planVersion = plan?.version ?? 0;
  const explainGuest = useCallback(
    async (guestId: string) => {
      const key = `${planVersion}:${guestId}`;
      const hit = explainCache.current.get(key);
      if (hit) return hit;
      try {
        const res = await explain(weddingId, guestId);
        explainCache.current.set(key, res);
        return res;
      } catch {
        return null;
      }
    },
    [planVersion, weddingId],
  );

  const clearErrors = useCallback(() => {
    setActionError(null);
    setLockError(null);
  }, []);

  return {
    weddingId,
    wedding,
    hall,
    plan,
    loading,
    loadError,
    busy,
    actionError,
    lockError,
    lastRun,
    rsvpResult,
    runSolve,
    submitRsvp,
    toggleLock,
    moveGuest,
    explainGuest,
    clearErrors,
  };
}

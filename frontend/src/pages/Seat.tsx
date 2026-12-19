import { useEffect, useState } from "react";
import { ApiError, seat } from "../api/client";
import type { SeatResult } from "../api/types";
import { TableGrid } from "../components/TableGrid";
import { GoldCard } from "../components/ui/Cards";
import { cleanTitle, splitTitle } from "../lib/coupleTitle";
import { directionsTo } from "../lib/directions";
import { getHallById, getHalls } from "../lib/halls";
import { CornerFlourish, Mandala } from "../theme/Ornaments";

interface SeatProps {
  weddingId: string;
}

type Found = { name: string; tableId: string };

/** The public guest page (phone first): search your name, see your table. */
export function Seat({ weddingId }: SeatProps) {
  const params = new URLSearchParams(window.location.search);
  const hall = getHallById(params.get("hall") ?? "lawn_tent") ?? getHalls()[0];
  const { couple, event } = splitTitle(cleanTitle(params.get("title")));

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SeatResult>([]);
  const [selected, setSelected] = useState<Found | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The text the shown results belong to, so "no guest" waits for a real answer.
  const [searched, setSearched] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await seat(weddingId, q);
        if (active) {
          setResults(res);
          setSearched(q);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not look up your seat.",
          );
          setResults([]);
          setSearched(q);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [weddingId, query]);

  function onQuery(next: string) {
    setQuery(next);
    if (next.trim().length < 2) {
      setResults([]);
      setError(null);
      setSearched("");
    }
  }

  const where = selected ? directionsTo(hall, selected.tableId) : null;

  return (
    <main className="seat-page">
      <Mandala
        className={`seat-hero-mandala${selected ? " is-small" : ""}`}
        size={selected ? 340 : 400}
      />
      <p className="seat-welcome">Welcome to the reception of</p>
      <h1 className="seat-couple">{couple}</h1>
      <p className="seat-event">
        {event ? `${event} · ` : ""}
        {hall.name}
      </p>

      {!selected ? (
        <GoldCard className="seat-search-card">
          <h2>Find your seat</h2>
          <label className="field-label" htmlFor="seat-name">
            Type your name as it was on the invitation
          </label>
          <input
            id="seat-name"
            type="search"
            className="input input-lg"
            autoComplete="off"
            autoFocus
            value={query}
            placeholder="At least 2 letters"
            onChange={(e) => onQuery(e.target.value)}
          />
          {loading && <p className="muted small">Searching…</p>}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          {results.length > 0 && (
            <ul className="seat-results">
              {results.map((r, i) => (
                <li key={`${r.name}-${r.tableId}-${i}`}>
                  <button
                    type="button"
                    className="seat-result-btn"
                    onClick={() => setSelected(r)}
                  >
                    <span>{r.name}</span>
                    <strong>{r.tableId}</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!loading &&
            !error &&
            query.trim().length >= 2 &&
            searched === query.trim() &&
            results.length === 0 && (
              <p className="muted" style={{ marginTop: "0.8rem" }}>
                No guest with that name. Try your first name only, or ask an
                usher.
              </p>
            )}
        </GoldCard>
      ) : (
        <>
          <GoldCard className="seat-answer">
            <p className="seat-answer-name">{selected.name}, you're at</p>
            <div className="seat-answer-table" role="status">
              {selected.tableId}
            </div>
            {where && <p className="seat-answer-where">{where.summary}</p>}
          </GoldCard>
          <div className="gold-card seat-mini-map">
            <TableGrid
              hall={hall}
              size="mini"
              selectedTableId={selected.tableId}
            />
          </div>
          {where && (
            <ol className="seat-steps">
              {where.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          <button
            type="button"
            className="btn btn-block btn-lg"
            onClick={() => {
              setSelected(null);
              setQuery("");
              setResults([]);
              setSearched("");
            }}
          >
            Search another name
          </button>
        </>
      )}

      <p className="seat-footer">
        <CornerFlourish size={22} className="no-print" /> Only names and table
        numbers are shown. Nobody else's details are shared.
      </p>
    </main>
  );
}

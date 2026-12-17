import { useEffect, useState } from "react";
import { ApiError, seat } from "../api/client";
import type { SeatResult } from "../api/types";
import { HallMap } from "../components/HallMap";
import { Legend } from "../components/Legend";
import { getHallById, getHalls } from "../lib/halls";

interface SeatProps {
  weddingId: string;
}

export function Seat({ weddingId }: SeatProps) {
  const params = new URLSearchParams(window.location.search);
  const hallId = params.get("hall") ?? "lawn_tent";
  const hall = getHallById(hallId) ?? getHalls()[0];

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SeatResult>([]);
  const [selected, setSelected] = useState<{
    name: string;
    tableId: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await seat(weddingId, trimmed);
        if (active) setResults(res);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : "Could not look up seat.",
          );
          setResults([]);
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

  function handleQueryChange(next: string) {
    setQuery(next);
    setSelected(null);
    if (next.trim().length < 2) {
      setResults([]);
      setError(null);
    }
  }

  return (
    <main className="container seat-page">
      <div className="card seat-card">
        <h1>Find Your Seat</h1>
        <p className="muted">{hall.name}</p>

        <label className="field-label" htmlFor="seat-name-input">
          Type your name
        </label>
        <input
          id="seat-name-input"
          type="search"
          className="input input-lg"
          placeholder="Type your name (at least 2 letters)…"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          autoFocus
        />

        {loading && <p className="muted small">Searching…</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        {results.length > 0 && (
          <ul className="seat-results">
            {results.map((item, idx) => {
              const isSelected =
                selected?.name === item.name &&
                selected?.tableId === item.tableId;
              return (
                <li key={`${item.name}-${item.tableId}-${idx}`}>
                  <button
                    type="button"
                    className={`seat-result-btn ${isSelected ? "seat-result-active" : ""}`}
                    onClick={() => setSelected(item)}
                  >
                    <span>{item.name}</span>
                    <strong>{item.tableId}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!loading &&
          query.trim().length >= 2 &&
          results.length === 0 &&
          !error && <p className="muted">No matching guest found.</p>}

        {selected && (
          <div className="seat-highlight-banner" role="status">
            <div className="muted small">{selected.name}</div>
            <div className="seat-table-callout">
              Your table: {selected.tableId}
            </div>
          </div>
        )}
      </div>

      <div className="card map-card">
        <HallMap
          hall={hall}
          highlightedTableId={selected?.tableId ?? null}
          selectedTableId={selected?.tableId ?? null}
        />
        <Legend />
      </div>
    </main>
  );
}

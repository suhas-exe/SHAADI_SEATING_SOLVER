import { useState } from "react";
import { ApiError, createSample, createWedding } from "../api/client";
import type { GuestRow, RowError, UploadWarning } from "../api/types";
import { HallMap } from "../components/HallMap";
import {
  nonBlankRows,
  parseGuestCsvFile,
  rowErrorSummary,
  validateGuestRows,
} from "../lib/csv";
import { getHalls } from "../lib/halls";

interface HomeProps {
  onNavigate: (path: string) => void;
}

function isRowErrorList(detail: unknown): detail is RowError[] {
  return (
    Array.isArray(detail) &&
    detail.every(
      (item) =>
        item &&
        typeof item === "object" &&
        "row" in item &&
        "field" in item &&
        "message" in item,
    )
  );
}

export function Home({ onNavigate }: HomeProps) {
  const halls = getHalls();
  const [selectedHallId, setSelectedHallId] = useState<string>(
    halls[0]?.id ?? "lawn_tent",
  );
  const [parsedRows, setParsedRows] = useState<GuestRow[] | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [csvError, setCsvError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"sample" | "upload" | null>(null);
  const [created, setCreated] = useState<{
    weddingId: string;
    warnings: UploadWarning[];
  } | null>(null);

  const guestCount = parsedRows ? nonBlankRows(parsedRows).length : 0;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setCsvError(null);
    setRowErrors([]);
    setApiError(null);
    setCreated(null);
    if (!file) {
      setParsedRows(null);
      setFileName("");
      return;
    }
    setFileName(file.name);
    const result = await parseGuestCsvFile(file);
    if (result.error) {
      setParsedRows(null);
      setCsvError(result.error);
      return;
    }
    if (nonBlankRows(result.rows).length === 0) {
      setParsedRows(null);
      setCsvError("CSV file has headers but no guest rows.");
      return;
    }
    const problems = validateGuestRows(result.rows);
    if (problems.length > 0) {
      setParsedRows(null);
      setApiError(rowErrorSummary(problems));
      setRowErrors(problems);
      // Let the same file be picked again after it's fixed.
      e.target.value = "";
      return;
    }
    setParsedRows(result.rows);
  }

  async function handleUploadSubmit() {
    if (!parsedRows) return;
    setBusy("upload");
    setApiError(null);
    setRowErrors([]);
    try {
      // Unfiltered rows, blank ones included, so the server's row numbers match ours.
      const res = await createWedding(selectedHallId, parsedRows);
      if (res.warnings && res.warnings.length > 0) {
        setCreated({ weddingId: res.weddingId, warnings: res.warnings });
        return;
      }
      onNavigate(`/w/${encodeURIComponent(res.weddingId)}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
        if (isRowErrorList(err.detail)) {
          setRowErrors(err.detail);
        }
      } else {
        setApiError("Could not upload guest list. Please try again.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleLoadSample() {
    setBusy("sample");
    setApiError(null);
    setRowErrors([]);
    try {
      const res = await createSample(selectedHallId);
      onNavigate(`/w/${encodeURIComponent(res.weddingId)}`);
    } catch (err) {
      setApiError(
        err instanceof ApiError
          ? err.message
          : "Could not load sample wedding.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="container home-page">
      <section className="hero-card">
        <h1>Shaadi Seating Solver</h1>
        <p className="muted">
          Seat 400 guests in seconds: elderly guests near heaters, wheelchair
          users at accessible tables, children with family, and keep-apart pairs
          separated.
        </p>
      </section>

      <section className="section">
        <h2>1. Pick a hall</h2>
        <div className="hall-grid">
          {halls.map((h) => {
            const totalSeats = h.tables.reduce((sum, t) => sum + t.seats, 0);
            const accessibleTables = h.tables.filter(
              (t) => t.accessible,
            ).length;
            const isSelected = h.id === selectedHallId;
            return (
              <button
                key={h.id}
                type="button"
                className={`hall-card ${isSelected ? "hall-card-active" : ""}`}
                onClick={() => setSelectedHallId(h.id)}
              >
                <HallMap hall={h} compact />
                <div className="hall-card-info">
                  <strong>{h.name}</strong>
                  <span className="muted small">
                    {h.tables.length} tables · {totalSeats} seats ·{" "}
                    {accessibleTables} accessible
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="section home-actions">
        <div className="card">
          <h2>2. Upload guest CSV</h2>
          <p className="muted small">
            Required columns:{" "}
            <code>
              guest_id, name, family_group, side, age_group, wheelchair,
              keep_apart_with, rsvp
            </code>
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            className="file-input"
            aria-label="Upload guest CSV"
            onChange={handleFileChange}
            disabled={busy !== null}
          />
          {fileName && parsedRows && (
            <p className="small text-green">
              Ready: <strong>{fileName}</strong> ({guestCount} guests)
            </p>
          )}
          {csvError && (
            <p className="error-text" role="alert">
              {csvError}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!parsedRows || busy !== null || created !== null}
            onClick={handleUploadSubmit}
          >
            {busy === "upload" ? "Uploading…" : "Create seating plan"}
          </button>
        </div>

        <div className="card sample-card">
          <h2>Or start with the sample wedding</h2>
          <p className="muted small">
            Loads 400 guests across Indian families, including elderly
            relatives, wheelchair users, and keep-apart pairs.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={handleLoadSample}
          >
            {busy === "sample" ? "Loading sample…" : "Load sample wedding"}
          </button>
        </div>
      </section>

      {created && (
        <section className="card" role="status">
          <strong>
            Guest list uploaded. {created.warnings.length}{" "}
            {created.warnings.length === 1 ? "note" : "notes"} on rows we
            accepted with a default:
          </strong>
          <table className="error-table">
            <thead>
              <tr>
                <th>Row</th>
                <th>Field</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {created.warnings.map((w, idx) => (
                <tr key={idx}>
                  <td>{w.row}</td>
                  <td>
                    {/* field can be missing until A-07; show the message anyway */}
                    {w.field ? <code>{w.field}</code> : "—"}
                  </td>
                  <td>{w.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onNavigate(`/w/${encodeURIComponent(created.weddingId)}`)
            }
          >
            Continue to planner
          </button>
        </section>
      )}

      {apiError && (
        <section className="card banner-conflict" role="alert">
          <strong>{apiError}</strong>
          {rowErrors.length > 0 && (
            <table className="error-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Field</th>
                  <th>Problem</th>
                </tr>
              </thead>
              <tbody>
                {rowErrors.map((err, idx) => (
                  <tr key={idx}>
                    <td>{err.row}</td>
                    <td>
                      <code>{err.field}</code>
                    </td>
                    <td>{err.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}

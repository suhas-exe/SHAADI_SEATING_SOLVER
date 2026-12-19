import { useMemo, useRef, useState } from "react";
import { ApiError, createSample, createWedding } from "../api/client";
import type { GuestRow, RowError, UploadWarning } from "../api/types";
import { TableGrid } from "../components/TableGrid";
import { GoldCard, PageHeader } from "../components/ui/Cards";
import { tabPath } from "../components/ui/TopNav";
import {
  nonBlankRows,
  parseGuestCsvFile,
  REQUIRED_GUEST_COLUMNS,
  rowErrorSummary,
  validateGuestRows,
} from "../lib/csv";
import {
  getCoupleTitle,
  setCoupleTitle,
  UPLOAD_TITLE,
} from "../lib/coupleTitle";
import { guestsToRows } from "../lib/guests";
import { getHalls } from "../lib/halls";
import type { WeddingState } from "../state/useWedding";

interface GuestsHallProps {
  /** The open wedding, or null on the start page. */
  ctx: WeddingState | null;
  onNavigate: (path: string, opts?: { remount?: boolean }) => void;
}

function isRowErrorList(detail: unknown): detail is RowError[] {
  return (
    Array.isArray(detail) &&
    detail.every(
      (d) => d && typeof d === "object" && "row" in d && "message" in d,
    )
  );
}

function summarise(rows: GuestRow[]) {
  const live = nonBlankRows(rows);
  const families = new Map<string, number>();
  const pairs = new Set<string>();
  let wheelchair = 0;
  for (const r of live) {
    const f = r.family_group.trim().toUpperCase();
    if (f && !f.startsWith("SOLO_"))
      families.set(f, (families.get(f) ?? 0) + 1);
    if (r.wheelchair.trim().toLowerCase() === "yes") wheelchair++;
    for (const id of r.keep_apart_with.split(";").map((s) => s.trim())) {
      if (id) pairs.add([r.guest_id.trim(), id].sort().join("|"));
    }
  }
  return {
    guests: live.length,
    families: [...families.values()].filter((n) => n >= 2).length,
    pairs: pairs.size,
    wheelchair,
  };
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

export function GuestsHall({ ctx, onNavigate }: GuestsHallProps) {
  const halls = getHalls();
  const current = ctx?.wedding ?? null;
  const [hallId, setHallId] = useState(
    current?.hallId ?? halls[0]?.id ?? "lawn_tent",
  );
  // The last file read (even with bad rows), and whether it can be saved.
  const [parsed, setParsed] = useState<GuestRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"upload" | "sample" | "hall" | null>(null);
  const [created, setCreated] = useState<{
    id: string;
    warnings: UploadWarning[];
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // What the preview shows: a freshly parsed file, else the open wedding's guests.
  const shown = useMemo(
    () => parsed ?? (current ? guestsToRows(current.guests) : null),
    [parsed, current],
  );
  const rows = parsed && rowErrors.length === 0 ? parsed : null;
  const badRows = new Set(rowErrors.map((e) => e.row)).size;
  const summary = shown ? summarise(shown) : null;
  const hallChanged = Boolean(current && hallId !== current.hallId);

  async function readFile(file: File | undefined) {
    setError(null);
    setRowErrors([]);
    setCreated(null);
    if (!file) return;
    setFileName(file.name);
    const result = await parseGuestCsvFile(file);
    if (result.error) {
      setParsed(null);
      setError(result.error);
      return;
    }
    if (nonBlankRows(result.rows).length === 0) {
      setParsed(null);
      setError("The CSV has a header row but no guests.");
      return;
    }
    const problems = validateGuestRows(result.rows);
    setRowErrors(problems);
    setParsed(result.rows);
    if (problems.length > 0) setError(rowErrorSummary(problems));
  }

  async function create(guestRows: GuestRow[], kind: "upload" | "hall") {
    setBusy(kind);
    setError(null);
    try {
      // Unfiltered rows (blank ones included) so the server's row numbers match ours.
      const res = await createWedding(hallId, guestRows);
      // Your own list: don't greet guests with the sample couple's names.
      if (kind === "upload") setCoupleTitle(res.weddingId, UPLOAD_TITLE);
      else
        setCoupleTitle(res.weddingId, getCoupleTitle(current?.weddingId ?? ""));
      if (res.warnings && res.warnings.length > 0) {
        setCreated({ id: res.weddingId, warnings: res.warnings });
        return;
      }
      onNavigate(tabPath(res.weddingId, kind === "hall" ? "solve" : "rules"), {
        remount: true,
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not save the guest list.",
      );
      if (err instanceof ApiError && isRowErrorList(err.detail))
        setRowErrors(err.detail);
    } finally {
      setBusy(null);
    }
  }

  async function loadSample() {
    setBusy("sample");
    setError(null);
    try {
      const res = await createSample(hallId);
      onNavigate(tabPath(res.weddingId, "rules"), { remount: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load the sample wedding.",
      );
    } finally {
      setBusy(null);
    }
  }

  const nextAction = rows ? (
    <button
      type="button"
      className="btn btn-cta"
      disabled={busy !== null}
      onClick={() => create(rows, "upload")}
    >
      {busy === "upload" ? "Saving…" : "Next: seating rules →"}
    </button>
  ) : current ? (
    <button
      type="button"
      className="btn btn-cta"
      onClick={() => onNavigate(tabPath(current.weddingId, "rules"))}
    >
      Next: seating rules →
    </button>
  ) : null;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Step 1 of 3 · Guests and hall"
        title="Who is coming, and where?"
        subtitle="Upload the guest list as a CSV or load the 400-guest sample wedding, then pick the hall. The solver uses both to seat everyone."
        actions={nextAction}
      />

      {created && (
        <div className="banner" role="status">
          <strong>
            Guest list saved. {created.warnings.length}{" "}
            {created.warnings.length === 1 ? "row was" : "rows were"} accepted
            with a default:
          </strong>
          {created.warnings.map((w, i) => (
            <span key={i} className="small">
              Row {w.row}
              {w.field ? ` (${w.field})` : ""}: {w.message}
            </span>
          ))}
          <div>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() =>
                onNavigate(tabPath(created.id, "rules"), { remount: true })
              }
            >
              Continue
            </button>
          </div>
        </div>
      )}

      <div className="layout-2">
        <GoldCard title="Guest list" aside="CSV, UTF-8, header row required">
          <div className="upload-grid">
            <div
              className={`dropzone${dragging ? " is-over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void readFile(e.dataTransfer.files?.[0]);
              }}
            >
              <svg
                className="dropzone-icon"
                width="34"
                height="34"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M12 16V4m0 0-5 5m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <strong>Drop your guest CSV here</strong>
              <span className="muted small">or</span>
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() => fileInput.current?.click()}
              >
                Choose file
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                hidden
                aria-label="Upload guest CSV"
                onChange={(e) => {
                  void readFile(e.target.files?.[0]);
                  e.target.value = ""; // let the same file be picked again after a fix
                }}
              />
              {fileName && <span className="muted small">{fileName}</span>}
            </div>

            <div className="inner-card sample-box">
              <h3>{current ? "This wedding" : "No list yet?"}</h3>
              <p className="muted">
                {current
                  ? `${current.guests.length} guests are loaded. Upload a new CSV to replace them, or start over with the sample.`
                  : "Load a generated wedding: 400 guests in about 60 families, with keep-apart pairs, elderly relatives and wheelchair users."}
              </p>
              <button
                type="button"
                className="btn btn-gold btn-block"
                disabled={busy !== null}
                onClick={loadSample}
              >
                {busy === "sample"
                  ? "Loading the sample…"
                  : current
                    ? "Start over with the sample"
                    : "Load sample wedding"}
              </button>
            </div>
          </div>

          <div className="column-chips">
            Columns:
            {REQUIRED_GUEST_COLUMNS.map((c) => (
              <code key={c}>{c}</code>
            ))}
          </div>

          {summary && (
            <div className="summary-bar" role="status">
              <span className="ok">
                ✓ {summary.guests - badRows} guests{" "}
                {rows || !parsed ? "loaded" : "read"}
              </span>
              {badRows > 0 && (
                <span className="warn">
                  {badRows} {badRows === 1 ? "row needs" : "rows need"} fixing
                </span>
              )}
              <span>
                {summary.families} families · {summary.pairs} keep-apart pairs ·{" "}
                {summary.wheelchair} wheelchair users
              </span>
            </div>
          )}

          {error && rowErrors.length === 0 && (
            <div className="row-error" role="alert">
              {error}
            </div>
          )}
          {rowErrors.length > 0 && (
            <div role="alert">
              {rowErrors.slice(0, 20).map((e, i) => (
                <div key={i} className="row-error">
                  <strong>Row {e.row}</strong>
                  {e.message}
                </div>
              ))}
              {rowErrors.length > 20 && (
                <p className="muted small">
                  …and {rowErrors.length - 20} more.
                </p>
              )}
            </div>
          )}

          {shown && (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Family</th>
                    <th>Side</th>
                    <th>Age</th>
                    <th>Wheelchair</th>
                    <th>Keep apart</th>
                    <th>RSVP</th>
                  </tr>
                </thead>
                <tbody>
                  {nonBlankRows(shown)
                    .slice(0, 8)
                    .map((r, i) => (
                      <tr key={`${i}-${r.guest_id}`}>
                        <td className="id">{r.guest_id}</td>
                        <td>{r.name}</td>
                        <td>{r.family_group}</td>
                        <td>{cap(r.side)}</td>
                        <td>{cap(r.age_group)}</td>
                        <td>{cap(r.wheelchair)}</td>
                        <td>{r.keep_apart_with}</td>
                        <td>{cap(r.rsvp)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </GoldCard>

        <GoldCard title="Hall template">
          <p className="muted">
            Each hall marks the stage, heaters, entrance and exits. Tables near
            heaters are warm; tables near the door are cold.
          </p>
          <div className="list-rows">
            {halls.map((h) => {
              const seats = h.tables.reduce((s, t) => s + t.seats, 0);
              const acc = h.tables.filter((t) => t.accessible).length;
              const heaters = h.features.filter(
                (f) => f.type === "heater",
              ).length;
              const selected = h.id === hallId;
              return (
                <button
                  key={h.id}
                  type="button"
                  className={`hall-option${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  disabled={busy !== null}
                  onClick={() => setHallId(h.id)}
                >
                  <span className="hall-thumb">
                    <TableGrid hall={h} size="tiny" airflow={false} />
                  </span>
                  <span>
                    <strong>{h.name}</strong>{" "}
                    {selected && (
                      <span className="pill pill-gold">Selected</span>
                    )}
                    <span className="muted small" style={{ display: "block" }}>
                      {h.tables.length} tables · {seats} seats · {acc}{" "}
                      accessible · {heaters} heaters
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {hallChanged && current && (
            <div className="banner" style={{ marginTop: "1rem" }} role="status">
              <span>
                Move these {current.guests.length} guests to the{" "}
                {halls.find((h) => h.id === hallId)?.name.toLowerCase()}? This
                starts a new wedding with the same guests; you'll solve again.
              </span>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-cta btn-sm"
                  disabled={busy !== null}
                  onClick={() => create(guestsToRows(current.guests), "hall")}
                >
                  {busy === "hall" ? "Moving…" : "Move to this hall"}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setHallId(current.hallId)}
                >
                  Keep the current hall
                </button>
              </div>
            </div>
          )}
        </GoldCard>
      </div>
    </main>
  );
}

import Papa from "papaparse";
import type { Guest, GuestRow, Plan, RowError } from "../api/types";

export const REQUIRED_GUEST_COLUMNS = [
  "guest_id",
  "name",
  "family_group",
  "side",
  "age_group",
  "wheelchair",
  "keep_apart_with",
  "rsvp",
] as const;

export interface CsvParseResult {
  rows: GuestRow[];
  missingColumns: string[];
  error?: string;
}

function toGuestRow(raw: Record<string, unknown>): GuestRow {
  const str = (key: string): string => {
    const val = raw[key];
    return val === undefined || val === null ? "" : String(val).trim();
  };
  return {
    guest_id: str("guest_id"),
    name: str("name"),
    family_group: str("family_group"),
    side: str("side"),
    age_group: str("age_group"),
    wheelchair: str("wheelchair"),
    keep_apart_with: str("keep_apart_with"),
    rsvp: str("rsvp"),
  };
}

/** An all-blank row (e.g. an empty line in Excel). Skipped, but still counted for row numbers. */
export const isBlankRow = (r: GuestRow): boolean =>
  Object.values(r).every((v) => v === "");

/** Guests only, without blank rows. */
export const nonBlankRows = (rows: GuestRow[]): GuestRow[] =>
  rows.filter((r) => !isBlankRow(r));

/**
 * Keeps blank lines (skipEmptyLines: false) so row numbers match the server's
 * and Excel's. Send the rows unfiltered in POST /weddings; the server skips
 * blank rows the same way. Header names are case-insensitive (Guest_ID, SIDE).
 */
export function parseGuestCsvText(csvText: string): CsvParseResult {
  const cleaned = csvText.replace(/^\ufeff/, "");
  const parsed = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: false,
    transformHeader: (header) =>
      header
        .replace(/^\ufeff/, "")
        .trim()
        .toLowerCase(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      rows: [],
      missingColumns: [],
      error:
        "Couldn't read this file as a CSV. In Excel, use Save As → CSV UTF-8, then upload that file.",
    };
  }

  const fields = (parsed.meta.fields ?? []).map((f) =>
    f
      .replace(/^\ufeff/, "")
      .trim()
      .toLowerCase(),
  );
  const missingColumns = REQUIRED_GUEST_COLUMNS.filter(
    (col) => !fields.includes(col),
  );
  if (missingColumns.length > 0) {
    return {
      rows: [],
      missingColumns,
      error: `Missing columns: ${missingColumns.join(", ")}`,
    };
  }

  const rows = parsed.data.map(toGuestRow);
  return { rows, missingColumns: [] };
}

const AGE_GROUPS = ["child", "adult", "elderly"];
const WHEELCHAIR_VALUES = ["yes", "y", "true", "1", "no", "n", "false", "0"];
const RSVP_VALUES = ["yes", "no", "late"];

/**
 * The same row errors the server rejects (agreed with lane B), so every
 * problem shows before upload. Row numbers follow OQ-12: the header is row 1,
 * the first guest is row 2, and blank rows are skipped but still counted.
 */
export function validateGuestRows(rows: GuestRow[]): RowError[] {
  const errors: RowError[] = [];
  const seenIds = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2;
    if (isBlankRow(r)) return;
    if (!r.guest_id) {
      errors.push({ row, field: "guest_id", message: "guest_id is required" });
    } else if (seenIds.has(r.guest_id)) {
      errors.push({
        row,
        field: "guest_id",
        message: `duplicate guest_id ${r.guest_id}`,
      });
    } else {
      seenIds.add(r.guest_id);
    }
    if (!r.name) {
      errors.push({ row, field: "name", message: "name is required" });
    }
    const side = r.side.toLowerCase();
    if (!side) {
      errors.push({ row, field: "side", message: "side is required" });
    } else if (side !== "bride" && side !== "groom") {
      errors.push({
        row,
        field: "side",
        message: `side must be bride or groom (got '${r.side}')`,
      });
    }
    const age = r.age_group.toLowerCase();
    if (age && !AGE_GROUPS.includes(age)) {
      errors.push({
        row,
        field: "age_group",
        message: `age_group must be child, adult or elderly (got '${r.age_group}')`,
      });
    }
    const wc = r.wheelchair.toLowerCase();
    if (wc && !WHEELCHAIR_VALUES.includes(wc)) {
      errors.push({
        row,
        field: "wheelchair",
        message: `wheelchair must be yes or no (got '${r.wheelchair}')`,
      });
    }
    const rsvp = r.rsvp.toLowerCase();
    if (rsvp && !RSVP_VALUES.includes(rsvp)) {
      errors.push({
        row,
        field: "rsvp",
        message: `rsvp must be yes, no or late (got '${r.rsvp}')`,
      });
    }
  });
  return errors;
}

/**
 * The warnings the server returns for accepted rows (lane B's wording).
 * The real ones come from POST /weddings; this copy only feeds mock mode.
 */
export function guestRowWarnings(rows: GuestRow[]): RowError[] {
  const ids = new Set(nonBlankRows(rows).map((r) => r.guest_id));
  const warnings: RowError[] = [];
  rows.forEach((r, i) => {
    const row = i + 2;
    if (isBlankRow(r)) return;
    if (!r.age_group) {
      warnings.push({
        row,
        field: "age_group",
        message: "age_group is blank; using adult",
      });
    }
    const partners = r.keep_apart_with
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const id of partners) {
      if (id === r.guest_id) {
        warnings.push({
          row,
          field: "keep_apart_with",
          message: `keep_apart_with ${id} is the guest themself; ignored`,
        });
      } else if (!ids.has(id)) {
        warnings.push({
          row,
          field: "keep_apart_with",
          message: `keep_apart_with ${id} not found; ignored`,
        });
      }
    }
  });
  return warnings;
}

/** "3 rows have problems. Fix them and upload again." (contract wording) */
export function rowErrorSummary(errors: RowError[]): string {
  const n = new Set(errors.map((e) => e.row)).size;
  return `${n} ${n === 1 ? "row has" : "rows have"} problems. Fix them and upload again.`;
}

export async function parseGuestCsvFile(file: File): Promise<CsvParseResult> {
  const text = await file.text();
  return parseGuestCsvText(text);
}

/**
 * Parse pasted CSV rows for the Late RSVP helper (accepts rows with or without header).
 */
export function parseLateRsvpCsvRows(text: string): CsvParseResult {
  const trimmed = text.replace(/^\ufeff/, "").trim();
  if (!trimmed) {
    return { rows: [], missingColumns: [], error: "No CSV rows provided." };
  }
  const firstLine = trimmed.split(/\r?\n/, 1)[0].toLowerCase();
  const hasHeader =
    firstLine.includes("guest_id") && firstLine.includes("name");
  const withHeader = hasHeader
    ? trimmed
    : `${REQUIRED_GUEST_COLUMNS.join(",")}\n${trimmed}`;
  const result = parseGuestCsvText(withHeader);
  return { ...result, rows: nonBlankRows(result.rows) };
}

function escapeCsvCell(raw: string): string {
  // A cell starting with = + - @ (or a tab/CR) runs as a formula in Excel: keep it text.
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildExportCsv(guests: Guest[], plan: Plan): string {
  const lockedSet = new Set(plan.locked);
  const header = "guest_id,name,family_group,table_id,locked";
  const lines = guests.map((g) => {
    const tableId = plan.assignments[g.guest_id] ?? "";
    const isLocked = lockedSet.has(g.guest_id) ? "yes" : "no";
    return [g.guest_id, g.name, g.family_group, tableId, isLocked]
      .map(escapeCsvCell)
      .join(",");
  });
  return `\ufeff${[header, ...lines].join("\r\n")}\r\n`;
}

export function downloadExportCsv(guests: Guest[], plan: Plan): void {
  const content = buildExportCsv(guests, plan);
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `seating-plan-${plan.weddingId}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

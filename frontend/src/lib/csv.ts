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

export function parseGuestCsvText(csvText: string): CsvParseResult {
  const cleaned = csvText.replace(/^\ufeff/, "");
  const parsed = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.replace(/^\ufeff/, "").trim(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      rows: [],
      missingColumns: [],
      error: parsed.errors[0].message,
    };
  }

  const fields = (parsed.meta.fields ?? []).map((f) =>
    f.replace(/^\ufeff/, "").trim(),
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

/**
 * Row checks that the contract (§2.1) treats as errors, so bad rows are shown
 * before upload. Other columns have defaults/warnings and are left to the server.
 * Row numbers follow OQ-12: the header is row 1, the first guest is row 2.
 */
export function validateGuestRows(rows: GuestRow[]): RowError[] {
  const errors: RowError[] = [];
  const seenIds = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2;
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
  });
  return errors;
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
  return parseGuestCsvText(withHeader);
}

function escapeCsvCell(value: string): string {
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

import Papa from "papaparse";
import type { Guest, GuestRow, Plan } from "../api/types";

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

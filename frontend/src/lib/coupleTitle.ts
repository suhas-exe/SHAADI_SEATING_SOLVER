/** The couple's name and event, shown on the hall map, seat page and QR card. */
export const DEFAULT_TITLE = "Ananya & Rohan · Winter reception";
/** Starting title for a wedding made from an uploaded CSV (edit it on the hall map). */
export const UPLOAD_TITLE = "Our wedding · Reception";
export const MAX_TITLE = 80;

const key = (weddingId: string) => `shaadi.title.${weddingId}`;

type KeyValue = Pick<Storage, "getItem" | "setItem">;

/** In-memory fallback when localStorage is missing or blocked (private mode, tests). */
const memory = new Map<string, string>();
const memoryStore: KeyValue = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
};

function storage(): KeyValue {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // blocked storage: fall through
  }
  return memoryStore;
}

export function cleanTitle(raw: string | null | undefined): string {
  const t = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE);
  return t || DEFAULT_TITLE;
}

export function getCoupleTitle(weddingId: string): string {
  return cleanTitle(storage().getItem(key(weddingId)));
}

export function setCoupleTitle(weddingId: string, title: string): string {
  const clean = cleanTitle(title);
  storage().setItem(key(weddingId), clean);
  return clean;
}

/** Splits "Ananya & Rohan · Winter reception" into the couple and the event. */
export function splitTitle(title: string): { couple: string; event: string } {
  const [couple, ...rest] = title.split("·");
  return { couple: couple.trim(), event: rest.join("·").trim() };
}

/** The guest seat page link, carrying the hall and the title. */
export function seatPath(
  weddingId: string,
  hallId: string,
  title: string,
): string {
  const q = new URLSearchParams({ hall: hallId, title: cleanTitle(title) });
  return `/seat/${encodeURIComponent(weddingId)}?${q.toString()}`;
}

import type {
  ApiErrorBody,
  CreateWeddingResponse,
  Explain,
  Guest,
  GuestRow,
  ParsedRule,
  ParseRuleResponse,
  Plan,
  SeatResult,
  SfnEnvelope,
  WeddingFull,
  OfflineBundle,
} from "./types";
import weddingMock from "../mocks/wedding.json";
import weddingFullMock from "../mocks/wedding_full.json";
import planMock from "../mocks/plan.json";
import planRsvpMock from "../mocks/plan_rsvp.json";
import planConflictsMock from "../mocks/plan_conflicts.json";
import explainMock from "../mocks/explain.json";
import seatMock from "../mocks/seat.json";
import offlineBundleMock from "../mocks/offline_plan.json";
import { guestRowWarnings, nonBlankRows } from "../lib/csv";

export class ApiError extends Error {
  detail?: unknown;
  status?: number;

  constructor(message: string, detail?: unknown, status?: number) {
    super(message);
    this.name = "ApiError";
    this.detail = detail;
    this.status = status;
  }
}

export interface ClientConfig {
  baseUrl?: string;
  useMocks?: boolean;
  offlineDemo?: boolean;
  mockDelayMs?: number;
  fetchFn?: typeof fetch;
  /** Waits before each retry of a 429/503 (tests pass [] or small values). */
  retryDelaysMs?: number[];
}

const RETRY_DELAYS_MS = [400, 1200, 2500];

function getSearchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function isOfflineDemo(): boolean {
  return getSearchParams().get("demo") === "offline";
}

export function isMocksEnabled(): boolean {
  return import.meta.env.VITE_USE_MOCKS === "true" || isOfflineDemo();
}

function getBaseUrl(override?: string): string {
  const base = override ?? (import.meta.env.VITE_API_URL as string | undefined);
  if (!base || base === "undefined") {
    throw new ApiError(
      "API URL is not configured. Set VITE_API_URL or open ?demo=offline.",
    );
  }
  return base.replace(/\/+$/, "");
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function unwrapEnvelope<T>(data: unknown): T {
  if (
    data &&
    typeof data === "object" &&
    "executionArn" in data &&
    "status" in data
  ) {
    const env = data as SfnEnvelope;
    if (env.status === "SUCCEEDED") {
      if (typeof env.output === "string") {
        return JSON.parse(env.output) as T;
      }
      return env.output as unknown as T;
    }
    let msg = env.error ?? "Solving failed.";
    if (env.cause) {
      try {
        const parsed = JSON.parse(env.cause) as { errorMessage?: string };
        msg = parsed.errorMessage ?? msg;
      } catch {
        msg = env.cause;
      }
    }
    throw new ApiError(msg);
  }
  return data as T;
}

async function httpCall<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  config?: ClientConfig,
): Promise<T> {
  const base = getBaseUrl(config?.baseUrl);
  const fetchFn = config?.fetchFn ?? fetch;
  const send = () =>
    fetchFn(`${base}${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  // Busy moments (many guests scanning the QR card at once) get 429/503 before
  // the request runs: wait and retry calls that are safe to repeat. Solve and
  // RSVP are not retried, since a 503 there can also mean a slow run.
  const retryable =
    method === "GET" || path === "/lock" || path === "/parse-rule";
  const delays = retryable ? (config?.retryDelaysMs ?? RETRY_DELAYS_MS) : [];
  let res: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await send();
      if (
        !(res.status === 429 || res.status === 503) ||
        attempt >= delays.length
      )
        break;
    } catch {
      if (attempt >= delays.length)
        throw new ApiError(
          "Can't reach the server. Try again, or open ?demo=offline.",
        );
    }
    await new Promise((r) =>
      setTimeout(r, delays[attempt] * (0.75 + Math.random() / 2)),
    );
  }

  const data = (await res.json().catch(() => ({}))) as Partial<ApiErrorBody> &
    Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      data.error ??
        (res.status === 429 || res.status === 503
          ? "The site is busy right now. Wait a few seconds and try again."
          : `Request failed (${res.status})`),
      data.detail,
      res.status,
    );
  }
  return unwrapEnvelope<T>(data);
}

function normaliseGuestRow(row: GuestRow): Guest {
  const sideRaw = row.side.trim().toLowerCase();
  const ageRaw = row.age_group.trim().toLowerCase();
  const wcRaw = row.wheelchair.trim().toLowerCase();
  const rsvpRaw = row.rsvp.trim().toLowerCase();
  return {
    guest_id: row.guest_id.trim(),
    name: row.name.trim(),
    family_group:
      row.family_group.trim().toUpperCase() || `SOLO_${row.guest_id.trim()}`,
    side: sideRaw === "groom" ? "groom" : "bride",
    age_group: ageRaw === "child" || ageRaw === "elderly" ? ageRaw : "adult",
    wheelchair: ["yes", "y", "true", "1"].includes(wcRaw) ? "yes" : "no",
    keep_apart_with: row.keep_apart_with.trim(),
    rsvp: rsvpRaw === "no" || rsvpRaw === "late" ? rsvpRaw : "yes",
  };
}

// Stateful in-memory store for mock and offline demo sessions
let mockWedding: WeddingFull = clone(weddingFullMock as WeddingFull);
let mockPlan: Plan | null = clone(planMock as Plan);
let offlineState: {
  wedding: WeddingFull;
  /** null after a new wedding is created, until Solve (as on the server). */
  plan: Plan | null;
  rsvpApplied: boolean;
} | null = null;

const NO_PLAN = () => new ApiError("No plan yet. Click Solve.", undefined, 404);

/** The offline plan, or the 404 the server gives before the first solve. */
function offlinePlan(): Plan {
  const plan = getOfflineState().plan;
  if (!plan) throw NO_PLAN();
  return plan;
}

function getOfflineState() {
  if (!offlineState) {
    const bundle = clone(offlineBundleMock as OfflineBundle);
    offlineState = {
      wedding: bundle.wedding,
      plan: bundle.plan,
      rsvpApplied: false,
    };
  }
  return offlineState;
}

export function resetMockState(): void {
  mockWedding = clone(weddingFullMock as WeddingFull);
  mockPlan = clone(planMock as Plan);
  offlineState = null;
}

function buildDynamicReasons(guest: Guest, plan: Plan): string[] {
  const tableId = plan.assignments[guest.guest_id];
  if (!tableId) return ["Guest is not currently assigned to a table."];
  const sameTableCount = Object.values(plan.assignments).filter(
    (t) => t === tableId,
  ).length;
  const reasons = [
    `Table ${tableId} (${sameTableCount} seated)`,
    guest.side === "bride"
      ? "On the bride's side of the hall"
      : "On the groom's side of the hall",
  ];
  if (guest.age_group === "elderly") {
    reasons.push("Warm zone away from entrance draughts");
  }
  if (guest.wheelchair === "yes") {
    reasons.push("Wheelchair-accessible table near an exit");
  }
  if (guest.keep_apart_with) {
    reasons.push("Kept separated from keep-apart guest");
  }
  if (plan.locked.includes(guest.guest_id)) {
    reasons.push("Pinned here by the planner");
  }
  if (plan.moved.includes(guest.guest_id)) {
    reasons.push("Moved to make room for late RSVP guests");
  }
  return reasons;
}

/** Mock/offline only: attach the warnings the server would return. */
function withWarnings(
  res: CreateWeddingResponse,
  guests: GuestRow[],
): CreateWeddingResponse {
  const warnings = guestRowWarnings(guests);
  return warnings.length > 0 ? { ...res, warnings } : res;
}

export async function createWedding(
  hallId: string,
  guests: GuestRow[],
  config?: ClientConfig,
): Promise<CreateWeddingResponse> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    const state = getOfflineState();
    state.wedding = {
      weddingId: state.wedding.weddingId,
      hallId,
      guests: nonBlankRows(guests).map(normaliseGuestRow),
    };
    state.plan = null;
    state.rsvpApplied = false;
    return withWarnings({ weddingId: state.wedding.weddingId }, guests);
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    const res = clone(weddingMock as CreateWeddingResponse);
    mockWedding = {
      weddingId: res.weddingId,
      hallId,
      guests: nonBlankRows(guests).map(normaliseGuestRow),
    };
    mockPlan = null;
    return withWarnings(res, guests);
  }
  return httpCall<CreateWeddingResponse>(
    "POST",
    "/weddings",
    { hallId, guests },
    config,
  );
}

export async function createSample(
  hallId: string,
  config?: ClientConfig,
): Promise<CreateWeddingResponse> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    const bundle = clone(offlineBundleMock as OfflineBundle);
    offlineState = {
      wedding: { ...bundle.wedding, hallId },
      plan: null,
      rsvpApplied: false,
    };
    return { weddingId: bundle.wedding.weddingId };
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    const res = clone(weddingMock as CreateWeddingResponse);
    mockWedding = {
      ...clone(weddingFullMock as WeddingFull),
      weddingId: res.weddingId,
      hallId,
    };
    mockPlan = null;
    return res;
  }
  return httpCall<CreateWeddingResponse>(
    "POST",
    "/weddings",
    { hallId, sample: true },
    config,
  );
}

export async function getWedding(
  weddingId: string,
  config?: ClientConfig,
): Promise<WeddingFull> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    return clone(getOfflineState().wedding);
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    return clone({ ...mockWedding, weddingId });
  }
  return httpCall<WeddingFull>(
    "GET",
    `/weddings/${encodeURIComponent(weddingId)}`,
    undefined,
    config,
  );
}

export async function getPlan(
  weddingId: string,
  config?: ClientConfig,
): Promise<Plan> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    return clone(offlinePlan());
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    if (getSearchParams().get("mock") === "conflicts") {
      return clone({ ...(planConflictsMock as Plan), weddingId });
    }
    if (!mockPlan) {
      throw new ApiError("No plan yet. Click Solve.", undefined, 404);
    }
    return clone({ ...mockPlan, weddingId });
  }
  return httpCall<Plan>(
    "GET",
    `/plan/${encodeURIComponent(weddingId)}`,
    undefined,
    config,
  );
}

export async function solve(
  weddingId: string,
  config?: ClientConfig,
): Promise<Plan> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    const bundle = clone(offlineBundleMock as OfflineBundle);
    const state = getOfflineState();
    state.plan = bundle.plan;
    state.rsvpApplied = false;
    return clone(state.plan);
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    if (getSearchParams().get("mock") === "conflicts") {
      mockPlan = clone({ ...(planConflictsMock as Plan), weddingId });
      return clone(mockPlan);
    }
    const basePlan = clone(planMock as Plan);
    basePlan.weddingId = weddingId;
    mockPlan = basePlan;
    return clone(mockPlan);
  }
  return httpCall<Plan>("POST", "/solve", { weddingId }, config);
}

export async function rsvp(
  weddingId: string,
  guests: GuestRow[],
  config?: ClientConfig,
): Promise<Plan> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    offlinePlan(); // like the server: a late RSVP needs a plan first
    const bundle = clone(offlineBundleMock as OfflineBundle);
    const state = getOfflineState();
    const normalised = guests.map(normaliseGuestRow);
    const existingIds = new Set(state.wedding.guests.map((g) => g.guest_id));
    for (const g of normalised) {
      if (!existingIds.has(g.guest_id)) state.wedding.guests.push(g);
    }
    state.plan = bundle.rsvpPlan;
    state.rsvpApplied = true;
    for (const g of normalised) {
      if (!state.plan.assignments[g.guest_id]) {
        state.plan.assignments[g.guest_id] = "T28";
      }
    }
    return clone(state.plan);
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    const normalised = guests.map(normaliseGuestRow);
    const existingIds = new Set(mockWedding.guests.map((g) => g.guest_id));
    for (const g of normalised) {
      if (!existingIds.has(g.guest_id)) mockWedding.guests.push(g);
    }
    const nextPlan = clone(planRsvpMock as Plan);
    nextPlan.weddingId = weddingId;
    for (const g of normalised) {
      if (!nextPlan.assignments[g.guest_id]) {
        nextPlan.assignments[g.guest_id] = "T28";
      }
    }
    mockPlan = nextPlan;
    return clone(mockPlan);
  }
  return httpCall<Plan>("POST", "/rsvp", { weddingId, guests }, config);
}

export async function lock(
  weddingId: string,
  guestId: string,
  tableId: string | null,
  config?: ClientConfig,
): Promise<Plan> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    const state = getOfflineState();
    const updated = clone(offlinePlan());
    if (tableId === null) {
      updated.locked = updated.locked.filter((id) => id !== guestId);
    } else {
      updated.assignments[guestId] = tableId;
      if (!updated.locked.includes(guestId)) updated.locked.push(guestId);
    }
    updated.version += 1;
    updated.moved = [];
    state.plan = updated;
    return clone(updated);
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    const current = mockPlan ? clone(mockPlan) : clone(planMock as Plan);
    current.weddingId = weddingId;
    if (tableId === null) {
      current.locked = current.locked.filter((id) => id !== guestId);
    } else {
      current.assignments[guestId] = tableId;
      if (!current.locked.includes(guestId)) current.locked.push(guestId);
    }
    current.version += 1;
    current.moved = [];
    mockPlan = current;
    return clone(current);
  }
  return httpCall<Plan>(
    "POST",
    "/lock",
    { weddingId, guestId, tableId },
    config,
  );
}

export async function explain(
  weddingId: string,
  guestId: string,
  config?: ClientConfig,
): Promise<Explain> {
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    const bundle = offlineBundleMock as OfflineBundle;
    const state = getOfflineState();
    const plan = offlinePlan();
    const tableId = plan.assignments[guestId] ?? "";
    const saved = bundle.explain[guestId];
    // The bundle's reasons are for the bundle's plans; after a pin or move, describe
    // the guest's current table instead of showing reasons for the old one.
    if (
      saved &&
      saved[0]?.startsWith(`Table ${tableId} `) &&
      !plan.locked.includes(guestId)
    ) {
      return { guestId, tableId, reasons: clone(saved) };
    }
    const guest = state.wedding.guests.find((g) => g.guest_id === guestId);
    return {
      guestId,
      tableId,
      reasons: guest ? buildDynamicReasons(guest, plan) : [`Table ${tableId}`],
    };
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    if (guestId === (explainMock as Explain).guestId) {
      return clone(explainMock as Explain);
    }
    const plan = mockPlan ?? (planMock as Plan);
    const guest = mockWedding.guests.find((g) => g.guest_id === guestId);
    const tableId = plan.assignments[guestId] ?? "";
    return {
      guestId,
      tableId,
      reasons: guest ? buildDynamicReasons(guest, plan) : [`Table ${tableId}`],
    };
  }
  return httpCall<Explain>(
    "GET",
    `/explain/${encodeURIComponent(weddingId)}/${encodeURIComponent(guestId)}`,
    undefined,
    config,
  );
}

export async function seat(
  weddingId: string,
  name: string,
  config?: ClientConfig,
): Promise<SeatResult> {
  const q = name.trim();
  const offline = config?.offlineDemo ?? isOfflineDemo();
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (offline) {
    await delay(config?.mockDelayMs ?? 300);
    if (q.length < 2) {
      throw new ApiError("Enter at least 2 characters.", undefined, 400);
    }
    const state = getOfflineState();
    const plan = state.plan;
    if (!plan) return [];
    const lower = q.toLowerCase();
    return state.wedding.guests
      .filter(
        (g) =>
          g.name.toLowerCase().includes(lower) &&
          Boolean(plan.assignments[g.guest_id]),
      )
      .slice(0, 10)
      .map((g) => ({
        name: g.name,
        tableId: plan.assignments[g.guest_id],
      }));
  }
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    if (q.length < 2) {
      throw new ApiError("Enter at least 2 characters.", undefined, 400);
    }
    const lower = q.toLowerCase();
    const plan = mockPlan ?? (planMock as Plan);
    const matches = mockWedding.guests
      .filter(
        (g) =>
          g.name.toLowerCase().includes(lower) &&
          Boolean(plan.assignments[g.guest_id]),
      )
      .slice(0, 10)
      .map((g) => ({ name: g.name, tableId: plan.assignments[g.guest_id] }));
    if (matches.length === 0 && lower === "kamla") {
      return clone(seatMock as SeatResult);
    }
    return matches;
  }
  return httpCall<SeatResult>(
    "GET",
    `/seat/${encodeURIComponent(weddingId)}?name=${encodeURIComponent(q)}`,
    undefined,
    config,
  );
}

const RULE_FORMS: [ParsedRule["type"], RegExp][] = [
  ["keep_apart", /^keep (.+?) (?:away|apart) from (.+?)$/],
  ["keep_apart", /^separate (.+?) (?:and|&|from) (.+?)$/],
  ["keep_apart", /^(.+?) (?:and|&) (.+?) (?:must|should) not sit together$/],
  ["keep_together", /^keep (.+?) (?:with|together with|next to) (.+?)$/],
  ["keep_together", /^(?:seat|sit) (.+?) (?:with|next to) (.+?)$/],
];

/**
 * Offline and mock stand-in for POST /parse-rule: the main sentence forms, with
 * exact names or ids. The server's parser (lane B) reads more phrasings.
 */
export function parseRuleLocally(
  text: string,
  guests: Guest[],
): ParsedRule | null {
  const clean = text.trim();
  if (!clean || clean.length > 200) return null;
  const lower = clean
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .replace(/\s+/g, " ");
  const find = (raw: string) => {
    const name = raw.trim().replace(/^(?:uncle|aunty|aunt) /, "");
    const hits = guests.filter(
      (g) => g.guest_id.toLowerCase() === name || g.name.toLowerCase() === name,
    );
    return hits.length === 1 ? hits[0].guest_id : null;
  };
  for (const [type, re] of RULE_FORMS) {
    const m = re.exec(lower);
    if (!m) continue;
    const a = find(m[1]);
    const b = find(m[2]);
    if (a && b && a !== b) return { type, guestIds: [a, b], text: clean };
  }
  return null;
}

export async function parseRule(
  weddingId: string,
  text: string,
  config?: ClientConfig,
): Promise<ParseRuleResponse> {
  const useMocks = config?.useMocks ?? isMocksEnabled();
  if (useMocks) {
    await delay(config?.mockDelayMs ?? 300);
    const offline = config?.offlineDemo ?? isOfflineDemo();
    const guests = offline
      ? getOfflineState().wedding.guests
      : mockWedding.guests;
    const rule = parseRuleLocally(text, guests);
    if (!rule) {
      throw new ApiError(
        "Couldn't match that sentence to two guests on the list.",
        undefined,
        400,
      );
    }
    return { rule };
  }
  return httpCall<ParseRuleResponse>(
    "POST",
    "/parse-rule",
    { weddingId, text },
    config,
  );
}

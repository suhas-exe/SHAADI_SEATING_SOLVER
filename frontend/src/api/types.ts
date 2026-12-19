/** Guest as sent in request bodies: CSV column names, string values (PROPOSED, OQ-16). */
export interface GuestRow {
  guest_id: string;
  name: string;
  family_group: string;
  side: string;
  age_group: string;
  wheelchair: string;
  keep_apart_with: string;
  rsvp: string;
}

/** Normalised guest from GET /weddings/{id} (PROPOSED, OQ-3). */
export interface Guest {
  guest_id: string;
  name: string;
  family_group: string;
  side: "bride" | "groom";
  age_group: "child" | "adult" | "elderly";
  wheelchair: "yes" | "no";
  keep_apart_with: string; // ids joined by ";"
  rsvp: "yes" | "no" | "late";
}

export interface HallFeature {
  type: "door" | "heater" | "exit" | "stage";
  x: number;
  y: number;
}

export interface HallTable {
  id: string;
  x: number;
  y: number;
  seats: number;
  accessible: boolean;
}

export interface Hall {
  id: string;
  name: string;
  width: number;
  height: number;
  features: HallFeature[];
  tables: HallTable[];
}

export interface Score {
  hardBreaks: number;
  soft: number;
  familiesTogether: number;
}

/** PROPOSED, OQ-1 */
export interface Conflict {
  rule:
    | "capacity"
    | "keep_apart"
    | "wheelchair"
    | "child_adult"
    | "rsvp_move_cap"
    | "infeasible_input";
  guestIds: string[];
  tableId: string | null;
  message: string;
  suggestedFix: string;
}

/** Frozen */
export interface Plan {
  weddingId: string;
  version: number;
  assignments: Record<string, string>; // guest_id -> table_id
  locked: string[];
  score: Score;
  moved: string[];
  conflicts: Conflict[];
}

export interface RowError {
  row: number;
  field: string;
  message: string;
}

export interface UploadWarning {
  row: number;
  field?: string;
  message: string;
}

export interface CreateWeddingResponse {
  weddingId: string;
  /**
   * Rows accepted with a default: {row, field, message} (OQ-12). `field` is
   * optional until lane A's placeholder handler is replaced at A-07.
   */
  warnings?: UploadWarning[];
}

/** PROPOSED, OQ-3 */
export interface WeddingFull {
  weddingId: string;
  hallId: string;
  guests: Guest[];
}

/** Strings (OQ-2) */
export interface Explain {
  guestId: string;
  tableId: string;
  reasons: string[];
}

export type SeatResult = { name: string; tableId: string }[];

export interface ApiErrorBody {
  error: string;
  detail?: unknown;
}

/** What /solve and /rsvp return when they go through Step Functions. */
export interface SfnEnvelope {
  executionArn: string;
  status: "SUCCEEDED" | "FAILED" | "TIMED_OUT" | "ABORTED";
  output?: string;
  error?: string;
  cause?: string;
}

export interface OfflineBundle {
  wedding: WeddingFull;
  plan: Plan;
  rsvpPlan: Plan;
  explain: Record<string, string[]>;
}

export interface ParsedRule {
  type: "keep_apart" | "keep_together";
  guestIds: string[];
  text: string;
}

export interface ParseRuleResponse {
  rule: ParsedRule;
}

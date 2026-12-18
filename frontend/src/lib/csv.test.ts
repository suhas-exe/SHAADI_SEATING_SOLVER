import { describe, expect, it } from "vitest";
import type { Guest, Plan } from "../api/types";
import {
  buildExportCsv,
  parseGuestCsvText,
  rowErrorSummary,
  validateGuestRows,
} from "./csv";

const HEADER =
  "guest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp\n";

describe("validateGuestRows (FE-02)", () => {
  it("accepts good rows, including blank optional columns", () => {
    const { rows } = parseGuestCsvText(
      HEADER +
        "G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes\n" +
        "G002,Raju Verma,,Groom,,,G117,\n",
    );
    expect(validateGuestRows(rows)).toEqual([]);
  });

  it("reports 3 bad rows with header-is-row-1 numbering", () => {
    const { rows } = parseGuestCsvText(
      HEADER +
        "G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes\n" +
        "G002,Raju Verma,VERMA_2,B,adult,no,,yes\n" +
        "G001,Asha Sharma,SHARMA_1,bride,adult,no,,yes\n" +
        "G004,,VERMA_2,groom,adult,no,,yes\n",
    );
    const errors = validateGuestRows(rows);
    expect(errors).toEqual([
      { row: 3, field: "side", message: "side must be bride or groom (got 'B')" },
      { row: 4, field: "guest_id", message: "duplicate guest_id G001" },
      { row: 5, field: "name", message: "name is required" },
    ]);
    expect(rowErrorSummary(errors)).toBe(
      "3 rows have problems. Fix them and upload again.",
    );
  });

  it("counts a row with several problems once", () => {
    const { rows } = parseGuestCsvText(HEADER + ",,,,,,,\n");
    const errors = validateGuestRows(rows);
    expect(errors.map((e) => e.field)).toEqual(["guest_id", "name", "side"]);
    expect(rowErrorSummary(errors)).toBe(
      "1 row has problems. Fix them and upload again.",
    );
  });
});

describe("CSV utilities", () => {
  it("parses valid CSV and strips UTF-8 BOM from first header", () => {
    const csv =
      "\ufeffguest_id,name,family_group,side,age_group,wheelchair,keep_apart_with,rsvp\n" +
      "G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes\n";
    const res = parseGuestCsvText(csv);
    expect(res.error).toBeUndefined();
    expect(res.missingColumns).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].guest_id).toBe("G001");
    expect(res.rows[0].name).toBe("Kamla Devi Sharma");
  });

  it("reports missing required columns", () => {
    const csv =
      "guest_id,name,family_group,age_group,wheelchair,keep_apart_with\nG001,Kamla,S1,elderly,no,\n";
    const res = parseGuestCsvText(csv);
    expect(res.missingColumns).toEqual(["side", "rsvp"]);
    expect(res.error).toBe("Missing columns: side, rsvp");
  });

  it("builds export CSV with UTF-8 BOM and locked status", () => {
    const guests: Guest[] = [
      {
        guest_id: "G001",
        name: "Kamla Devi, Sharma",
        family_group: "SHARMA_1",
        side: "bride",
        age_group: "elderly",
        wheelchair: "no",
        keep_apart_with: "",
        rsvp: "yes",
      },
    ];
    const plan: Plan = {
      weddingId: "w_ab12cd",
      version: 1,
      assignments: { G001: "T4" },
      locked: ["G001"],
      score: { hardBreaks: 0, soft: 10, familiesTogether: 1 },
      moved: [],
      conflicts: [],
    };
    const out = buildExportCsv(guests, plan);
    expect(
      out.startsWith("\ufeffguest_id,name,family_group,table_id,locked"),
    ).toBe(true);
    expect(out).toContain('G001,"Kamla Devi, Sharma",SHARMA_1,T4,yes');
  });
});

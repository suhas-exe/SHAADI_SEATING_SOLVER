import { describe, expect, it } from "vitest";
import type { Guest, Plan } from "../api/types";
import {
  buildExportCsv,
  guestRowWarnings,
  nonBlankRows,
  parseGuestCsvText,
  parseLateRsvpCsvRows,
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
      {
        row: 3,
        field: "side",
        message: "side must be bride or groom (got 'B')",
      },
      { row: 4, field: "guest_id", message: "duplicate guest_id G001" },
      { row: 5, field: "name", message: "name is required" },
    ]);
    expect(rowErrorSummary(errors)).toBe(
      "3 rows have problems. Fix them and upload again.",
    );
  });

  it("counts a row with several problems once", () => {
    const { rows } = parseGuestCsvText(HEADER + ",,SHARMA_1,,,,,\n");
    const errors = validateGuestRows(rows);
    expect(errors.map((e) => e.field)).toEqual(["guest_id", "name", "side"]);
    expect(errors[2].message).toBe("side is required");
    expect(rowErrorSummary(errors)).toBe(
      "1 row has problems. Fix them and upload again.",
    );
  });

  it("skips blank lines but still counts them, like the server and Excel", () => {
    const { rows } = parseGuestCsvText(
      HEADER +
        "G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes\n" +
        "\n" +
        ",,,,,,,\n" +
        "G004,Asha,SHARMA_1,x,adult,no,,yes\n",
    );
    expect(validateGuestRows(rows)).toEqual([
      {
        row: 5,
        field: "side",
        message: "side must be bride or groom (got 'x')",
      },
    ]);
    expect(nonBlankRows(rows)).toHaveLength(2);
  });

  it("rejects bad age_group, wheelchair and rsvp values but allows blanks", () => {
    const { rows } = parseGuestCsvText(
      HEADER +
        "G001,A,F1,bride,teen,maybe,,perhaps\n" +
        "G002,B,F1,bride,ELDERLY,Y,,LATE\n" +
        "G003,C,F1,groom,,,,\n",
    );
    expect(validateGuestRows(rows)).toEqual([
      {
        row: 2,
        field: "age_group",
        message: "age_group must be child, adult or elderly (got 'teen')",
      },
      {
        row: 2,
        field: "wheelchair",
        message: "wheelchair must be yes or no (got 'maybe')",
      },
      {
        row: 2,
        field: "rsvp",
        message: "rsvp must be yes, no or late (got 'perhaps')",
      },
    ]);
  });
});

describe("parseGuestCsvText headers", () => {
  it("reads header names case-insensitively", () => {
    const res = parseGuestCsvText(
      "Guest_ID,Name,Family_Group,SIDE,Age_Group,Wheelchair,Keep_Apart_With,RSVP\n" +
        "G001,Kamla Devi Sharma,SHARMA_1,bride,elderly,no,,yes\n",
    );
    expect(res.error).toBeUndefined();
    expect(res.rows[0].side).toBe("bride");
    expect(res.rows[0].guest_id).toBe("G001");
  });
});

describe("guestRowWarnings (server wording, mock mode)", () => {
  it("warns on blank age_group, unknown and self keep-apart ids", () => {
    const { rows } = parseGuestCsvText(
      HEADER +
        "G001,Kamla,SHARMA_1,bride,,no,G001,yes\n" +
        "\n" +
        "G002,Raju,VERMA_2,groom,adult,no,G999; G001,yes\n",
    );
    expect(guestRowWarnings(rows)).toEqual([
      {
        row: 2,
        field: "age_group",
        message: "age_group is blank; using adult",
      },
      {
        row: 2,
        field: "keep_apart_with",
        message: "keep_apart_with G001 is the guest themself; ignored",
      },
      {
        row: 4,
        field: "keep_apart_with",
        message: "keep_apart_with G999 not found; ignored",
      },
    ]);
  });
});

describe("parseLateRsvpCsvRows", () => {
  it("drops blank pasted lines", () => {
    const res = parseLateRsvpCsvRows(
      "G401,Ravi Sharma,SHARMA_9,bride,adult,no,,late\n\n" +
        "G402,Meena Sharma,SHARMA_9,bride,adult,no,,late\n",
    );
    expect(res.rows.map((r) => r.guest_id)).toEqual(["G401", "G402"]);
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
    expect(nonBlankRows(res.rows)).toHaveLength(1);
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

  it("keeps formula-looking names as text in the export", () => {
    const g = (guest_id: string, name: string): Guest => ({
      guest_id,
      name,
      family_group: "X",
      side: "bride",
      age_group: "adult",
      wheelchair: "no",
      keep_apart_with: "",
      rsvp: "yes",
    });
    const plan: Plan = {
      weddingId: "w_x",
      version: 1,
      assignments: { G1: "T1", G2: "T1", G3: "T1" },
      locked: [],
      score: { hardBreaks: 0, soft: 0, familiesTogether: 1 },
      moved: [],
      conflicts: [],
    };
    const out = buildExportCsv(
      [
        g("G1", '=HYPERLINK("http://x","y")'),
        g("G2", "@SUM(A1)"),
        g("G3", "Asha"),
      ],
      plan,
    );
    expect(out).toContain(`G1,"'=HYPERLINK(""http://x"",""y"")",X,T1,no`);
    expect(out).toContain("G2,'@SUM(A1),X,T1,no");
    expect(out).toContain("G3,Asha,X,T1,no");
  });

  it("explains a file that isn't a CSV in plain words", () => {
    const res = parseGuestCsvText("\u0000PK\u0003 not a csv");
    expect(res.error).toMatch(/CSV UTF-8/);
  });
});

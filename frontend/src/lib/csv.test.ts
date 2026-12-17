import { describe, expect, it } from "vitest";
import type { Guest, Plan } from "../api/types";
import { buildExportCsv, parseGuestCsvText } from "./csv";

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

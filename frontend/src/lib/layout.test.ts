import { describe, expect, it } from "vitest";
import type { Hall, OfflineBundle, Plan } from "../api/types";
import banquet from "../mocks/halls/banquet_hall.json";
import lawn from "../mocks/halls/lawn_tent.json";
import rooftop from "../mocks/halls/rooftop_terrace.json";
import offline from "../mocks/offline_plan.json";
import {
  cleanTitle,
  DEFAULT_TITLE,
  getCoupleTitle,
  seatPath,
  setCoupleTitle,
  splitTitle,
} from "./coupleTitle";
import { directionsTo } from "./directions";
import { familyName, guestsToRows, withKeepApart } from "./guests";
import { hallGrid, rowLetter } from "./hallGrid";
import {
  familyCount,
  hardRuleStats,
  keepApartPairs,
  seatingStats,
  softBreakdown,
} from "./planStats";

const LAWN = lawn as Hall;
const BUNDLE = offline as unknown as OfflineBundle;

describe("hallGrid", () => {
  it.each([
    [LAWN, 6, 8, 4],
    [banquet as Hall, 5, 10, 5],
    [rooftop as Hall, 6, 8, 4],
  ])("puts %s tables on a rows x cols grid", (hall, rows, cols, brideCols) => {
    const g = hallGrid(hall);
    expect([g.rows, g.cols, g.brideCols]).toEqual([rows, cols, brideCols]);
    expect(g.tables).toHaveLength(hall.tables.length);
    const cells = new Set(g.tables.map((t) => `${t.row},${t.col}`));
    expect(cells.size).toBe(hall.tables.length); // no two tables share a cell
    for (const t of g.tables) {
      expect(t.side).toBe(t.col < brideCols ? "bride" : "groom");
    }
  });

  it("marks rows next to heaters", () => {
    const g = hallGrid(LAWN);
    expect(g.heaterRows.map((h) => h.side).sort()).toEqual(["left", "right"]);
    expect(g.heaterRows.every((h) => h.row <= 1)).toBe(true);
  });

  it("letters rows from the stage", () => {
    expect([rowLetter(0), rowLetter(2)]).toEqual(["A", "C"]);
  });
});

describe("softBreakdown", () => {
  it("matches the solver's soft score for the offline plan", () => {
    const b = softBreakdown(BUNDLE.wedding.guests, LAWN, BUNDLE.plan);
    expect(b.moves).toBe(0);
    expect(b.total).toBeCloseTo(BUNDLE.plan.score.soft, 0);
    expect(b.family + b.elderly + b.sides).toBeCloseTo(b.total, 6);
  });

  it("adds 15 per moved guest after a late RSVP, from plan.moved", () => {
    const late = BUNDLE.rsvpPlan;
    const guests = [
      ...BUNDLE.wedding.guests,
      ...Object.keys(late.assignments)
        .filter((id) => !BUNDLE.wedding.guests.some((g) => g.guest_id === id))
        .map((id) => ({
          guest_id: id,
          name: id,
          family_group: "LATE_1",
          side: "bride" as const,
          age_group: "adult" as const,
          wheelchair: "no" as const,
          keep_apart_with: "",
          rsvp: "late" as const,
        })),
    ];
    const b = softBreakdown(guests, LAWN, late);
    expect(late.moved.length).toBeGreaterThan(0);
    expect(b.moves).toBe(15 * late.moved.length);
    // A later pin or solve saves moved: [] and the server drops the move cost.
    expect(softBreakdown(guests, LAWN, { ...late, moved: [] }).moves).toBe(0);
  });
});

describe("hardRuleStats", () => {
  it("counts the sample's rules as all met", () => {
    const s = hardRuleStats(BUNDLE.wedding.guests, LAWN, BUNDLE.plan);
    expect(s.overCapacity).toBe(0);
    expect(s.keepApartPairs).toBeGreaterThan(0);
    expect(s.keepApartBroken).toBe(0);
    expect(s.closestPairTables).toBeGreaterThanOrEqual(1);
    expect(s.wheelchairOk).toBe(s.wheelchairUsers);
    expect(s.childrenOk).toBe(s.children);
    expect(s.unseated).toBe(0);
  });

  it("spots a child alone and a broken keep-apart pair", () => {
    const plan: Plan = {
      ...BUNDLE.plan,
      assignments: { ...BUNDLE.plan.assignments },
    };
    const [a, b] = keepApartPairs(BUNDLE.wedding.guests)[0];
    plan.assignments[b.guest_id] = plan.assignments[a.guest_id];
    const kid = BUNDLE.wedding.guests.find((g) => g.age_group === "child")!;
    const empty = LAWN.tables.find(
      (t) => !Object.values(plan.assignments).includes(t.id),
    );
    plan.assignments[kid.guest_id] = empty?.id ?? "T1";
    const s = hardRuleStats(BUNDLE.wedding.guests, LAWN, plan);
    expect(s.keepApartBroken).toBe(1);
    expect(s.childrenOk).toBe(s.children - 1);
  });
});

describe("counts", () => {
  it("counts families of 2+, seats and pairs", () => {
    expect(familyCount(BUNDLE.wedding.guests)).toBeGreaterThanOrEqual(
      BUNDLE.plan.score.familiesTogether,
    );
    const s = seatingStats(LAWN, BUNDLE.plan);
    expect(s.seated).toBe(Object.keys(BUNDLE.plan.assignments).length);
    expect(s.seats).toBe(408);
    expect(s.emptySeats).toBe(s.seats - s.seated);
  });
});

describe("directionsTo", () => {
  it("describes the row, side and heater for a front table", () => {
    const g = hallGrid(LAWN);
    const front = g.tables.find((t) => t.row === 0 && t.col === 1)!;
    const d = directionsTo(LAWN, front.table.id)!;
    expect(d.rowLetter).toBe("A");
    expect(d.side).toBe("bride");
    expect(d.nearHeater).toBe(true);
    expect(d.summary).toBe("Row A · Bride side · next to the heater");
    expect(d.steps).toHaveLength(3);
    expect(d.steps[1]).toBe("Walk towards the stage, past five rows.");
    expect(d.steps[0]).toContain("left aisle");
  });

  it("counts from the centre aisle and skips the heater far away", () => {
    const g = hallGrid(LAWN);
    const back = g.tables
      .filter((t) => t.row === g.rows - 1 && t.side === "groom")
      .sort((a, b) => a.col - b.col)[0];
    const d = directionsTo(LAWN, back.table.id)!;
    expect(d.summary).toBe(`Row ${back.rowLetter} · Groom side`);
    expect(d.steps[1]).toBe("Your row is the first one in front of you.");
    expect(d.steps[2]).toContain(`first one in row ${back.rowLetter}`);
    expect(directionsTo(LAWN, "T999")).toBeNull();
  });
});

describe("coupleTitle", () => {
  it("round-trips through storage and falls back to the default", () => {
    expect(getCoupleTitle("w_none")).toBe(DEFAULT_TITLE);
    expect(setCoupleTitle("w_t1", "  Meera &  Kabir · Sangeet ")).toBe(
      "Meera & Kabir · Sangeet",
    );
    expect(getCoupleTitle("w_t1")).toBe("Meera & Kabir · Sangeet");
    expect(cleanTitle("   ")).toBe(DEFAULT_TITLE);
    expect(splitTitle("Meera & Kabir · Sangeet")).toEqual({
      couple: "Meera & Kabir",
      event: "Sangeet",
    });
  });

  it("builds the seat link with hall and title", () => {
    const path = seatPath("w_ab12cd", "lawn_tent", "A & B · Reception");
    const url = new URL(path, "https://x.test");
    expect(url.pathname).toBe("/seat/w_ab12cd");
    expect(url.searchParams.get("hall")).toBe("lawn_tent");
    expect(url.searchParams.get("title")).toBe("A & B · Reception");
  });
});

describe("guests helpers", () => {
  it("adds a keep-apart pair to both guests once", () => {
    const rows = guestsToRows(BUNDLE.wedding.guests.slice(0, 3));
    const [a, b] = rows.map((r) => r.guest_id);
    const once = withKeepApart(rows, a, b);
    const twice = withKeepApart(once, a, b);
    expect(twice[0].keep_apart_with.split(";")).toContain(b);
    expect(twice[1].keep_apart_with.split(";")).toContain(a);
    expect(twice).toEqual(once);
  });

  it("turns SOLO groups back into blanks and names families", () => {
    const solo = BUNDLE.wedding.guests.find((g) =>
      g.family_group.startsWith("SOLO_"),
    )!;
    expect(guestsToRows([solo])[0].family_group).toBe("");
    expect(familyName("SHARMA_9")).toBe("Sharma");
    expect(familyName("SOLO_G1")).toBe("");
  });
});

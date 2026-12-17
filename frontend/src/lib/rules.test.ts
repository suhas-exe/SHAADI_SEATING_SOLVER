import { describe, expect, it } from "vitest";
import type { Guest, Hall, Plan } from "../api/types";
import { checkMove } from "./rules";

const hall: Hall = {
  id: "test",
  name: "Test",
  width: 1000,
  height: 700,
  features: [],
  tables: [
    { id: "T1", x: 100, y: 100, seats: 2, accessible: false },
    { id: "T2", x: 250, y: 100, seats: 4, accessible: true },
    { id: "T3", x: 400, y: 100, seats: 4, accessible: false },
  ],
};

const guests: Guest[] = [
  {
    guest_id: "G1",
    name: "Raju Verma",
    family_group: "VERMA_1",
    side: "groom",
    age_group: "adult",
    wheelchair: "no",
    keep_apart_with: "G2",
    rsvp: "yes",
  },
  {
    guest_id: "G2",
    name: "Mohan Verma",
    family_group: "VERMA_2",
    side: "groom",
    age_group: "adult",
    wheelchair: "no",
    keep_apart_with: "",
    rsvp: "yes",
  },
  {
    guest_id: "G3",
    name: "Devika Kapoor",
    family_group: "KAPOOR_1",
    side: "bride",
    age_group: "elderly",
    wheelchair: "yes",
    keep_apart_with: "",
    rsvp: "yes",
  },
  {
    guest_id: "G4",
    name: "Aarav Sharma",
    family_group: "SHARMA_1",
    side: "bride",
    age_group: "child",
    wheelchair: "no",
    keep_apart_with: "",
    rsvp: "yes",
  },
  {
    guest_id: "G5",
    name: "Kamla Sharma",
    family_group: "SHARMA_1",
    side: "bride",
    age_group: "elderly",
    wheelchair: "no",
    keep_apart_with: "",
    rsvp: "yes",
  },
];

const plan: Plan = {
  weddingId: "w_test",
  version: 1,
  assignments: {
    G1: "T1",
    G2: "T2",
    G3: "T2",
    G4: "T1",
    G5: "T1",
  },
  locked: [],
  score: { hardBreaks: 0, soft: 0, familiesTogether: 1 },
  moved: [],
  conflicts: [],
};

describe("checkMove", () => {
  it("flags full table capacity", () => {
    const warnings = checkMove(guests[1], "T1", guests, hall, plan);
    expect(warnings.some((w) => w.includes("T1 is full"))).toBe(true);
  });

  it("flags wheelchair user moving to non-accessible table", () => {
    const warnings = checkMove(guests[2], "T3", guests, hall, plan);
    expect(warnings).toContain("T3 isn't wheelchair accessible.");
  });

  it("flags keep-apart conflict bidirectionally", () => {
    // G1 lists G2, moving G2 to T1 (or G1 to T2) must warn
    const w1 = checkMove(guests[0], "T2", guests, hall, plan);
    expect(w1.some((w) => w.includes("kept apart from Mohan Verma"))).toBe(
      true,
    );

    const w2 = checkMove(guests[1], "T1", guests, hall, plan);
    expect(w2.some((w) => w.includes("kept apart from Raju Verma"))).toBe(true);
  });

  it("flags child moving without a family adult and last adult leaving a child behind", () => {
    const wChild = checkMove(guests[3], "T3", guests, hall, plan);
    expect(wChild).toContain(
      "Aarav Sharma would be without an adult from the SHARMA_1 family.",
    );

    const wAdult = checkMove(guests[4], "T3", guests, hall, plan);
    expect(wAdult).toContain(
      "Aarav Sharma would be without an adult from the SHARMA_1 family.",
    );
  });

  it("returns no warnings for a valid move", () => {
    const warnings = checkMove(guests[1], "T3", guests, hall, plan);
    expect(warnings).toEqual([]);
  });
});

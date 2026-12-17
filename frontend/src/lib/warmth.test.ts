import { describe, expect, it } from "vitest";
import type { Hall } from "../api/types";
import { computeWarmth, warmthColor } from "./warmth";

describe("computeWarmth", () => {
  it("scales warmth between 0 (coldest near door) and 1 (warmest near heater)", () => {
    const hall: Hall = {
      id: "test_hall",
      name: "Test Hall",
      width: 1000,
      height: 700,
      features: [
        { type: "heater", x: 100, y: 100 },
        { type: "door", x: 900, y: 600 },
      ],
      tables: [
        { id: "T1", x: 100, y: 100, seats: 10, accessible: false },
        { id: "T2", x: 500, y: 350, seats: 10, accessible: false },
        { id: "T3", x: 900, y: 600, seats: 10, accessible: false },
      ],
    };

    const w = computeWarmth(hall);
    expect(w.T1).toBeCloseTo(1, 5);
    expect(w.T2).toBeCloseTo(0.5, 2);
    expect(w.T3).toBeCloseTo(0, 5);
  });

  it("returns 0.5 for every table when all raw warmth values are equal", () => {
    const hall: Hall = {
      id: "uniform",
      name: "Uniform",
      width: 1000,
      height: 700,
      features: [],
      tables: [
        { id: "T1", x: 200, y: 200, seats: 8, accessible: true },
        { id: "T2", x: 400, y: 200, seats: 8, accessible: false },
      ],
    };
    const w = computeWarmth(hall);
    expect(w.T1).toBe(0.5);
    expect(w.T2).toBe(0.5);
  });

  it("maps 0 to cold blue and 1 to warm amber", () => {
    expect(warmthColor(0)).toBe("hsl(210, 75%, 55%)");
    expect(warmthColor(1)).toBe("hsl(35, 75%, 55%)");
  });
});

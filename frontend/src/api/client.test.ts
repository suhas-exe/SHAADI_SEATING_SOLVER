import { describe, expect, it, vi } from "vitest";
import type { Plan } from "./types";
import {
  ApiError,
  explain,
  getWedding,
  resetMockState,
  rsvp,
  seat,
  solve,
  unwrapEnvelope,
} from "./client";

describe("API client", () => {
  it("makes zero fetch calls when useMocks is true", async () => {
    resetMockState();
    const fetchSpy = vi.fn();
    const plan = await solve("w_ab12cd", {
      useMocks: true,
      offlineDemo: false,
      mockDelayMs: 0,
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(plan.score.hardBreaks).toBe(0);
  });

  it("calls baseUrl when useMocks is false and never calls undefined/solve", async () => {
    await expect(
      solve("w_ab12cd", { useMocks: false, offlineDemo: false, baseUrl: "" }),
    ).rejects.toThrow(/API URL is not configured/);

    const samplePlan: Plan = {
      weddingId: "w_123",
      version: 1,
      assignments: { G001: "T1" },
      locked: [],
      score: { hardBreaks: 0, soft: 12, familiesTogether: 1 },
      moved: [],
      conflicts: [],
    };
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => samplePlan,
    });
    const res = await solve("w_123", {
      useMocks: false,
      offlineDemo: false,
      baseUrl: "https://api.example.com/",
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.example.com/solve",
      expect.objectContaining({ method: "POST" }),
    );
    expect(res).toEqual(samplePlan);
  });

  it("unwraps Step Functions SUCCEEDED, throws plain cause on FAILED, and passes plain plan through", () => {
    const plan: Plan = {
      weddingId: "w_123",
      version: 2,
      assignments: { G001: "T4" },
      locked: [],
      score: { hardBreaks: 0, soft: 5, familiesTogether: 1 },
      moved: [],
      conflicts: [],
    };

    expect(
      unwrapEnvelope<Plan>({
        executionArn: "arn:aws:states:ap-southeast-2:123:express:x",
        status: "SUCCEEDED",
        output: JSON.stringify(plan),
      }),
    ).toEqual(plan);

    expect(() =>
      unwrapEnvelope<Plan>({
        executionArn: "arn:aws:states:ap-southeast-2:123:express:y",
        status: "FAILED",
        error: "InfeasibleInput",
        cause: JSON.stringify({
          errorMessage: "420 guests, 400 seats. Add 2 tables of 10.",
        }),
      }),
    ).toThrow("420 guests, 400 seats. Add 2 tables of 10.");

    expect(unwrapEnvelope<Plan>(plan)).toEqual(plan);
  });

  it("throws friendly ApiError on network error", async () => {
    const failingFetch = vi
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(
      solve("w_123", {
        useMocks: false,
        offlineDemo: false,
        baseUrl: "https://api.example.com",
        fetchFn: failingFetch as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("supports ?demo=offline flow with zero network calls", async () => {
    resetMockState();
    const fetchSpy = vi.fn();
    const cfg = {
      offlineDemo: true,
      mockDelayMs: 0,
      fetchFn: fetchSpy as unknown as typeof fetch,
    };

    const wedding = await getWedding("w_ab12cd", cfg);
    const solved = await solve(wedding.weddingId, cfg);
    const exp = await explain(wedding.weddingId, "G001", cfg);
    const afterRsvp = await rsvp(
      wedding.weddingId,
      [
        {
          guest_id: "G401",
          name: "Shanti Devi Sharma",
          family_group: "SHARMA_9",
          side: "bride",
          age_group: "elderly",
          wheelchair: "yes",
          keep_apart_with: "",
          rsvp: "late",
        },
      ],
      cfg,
    );
    const seatHits = await seat(wedding.weddingId, "kamla", cfg);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(solved.score.hardBreaks).toBe(0);
    expect(exp.reasons.length).toBeGreaterThan(0);
    expect(afterRsvp.moved.length).toBeGreaterThan(0);
    expect(seatHits.some((s) => s.name === "Kamla Devi Sharma")).toBe(true);
  });
});

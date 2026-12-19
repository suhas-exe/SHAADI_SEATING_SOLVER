import { describe, expect, it, vi } from "vitest";
import type { Plan } from "./types";
import {
  ApiError,
  createSample,
  explain,
  getPlan,
  getWedding,
  lock,
  parseRule,
  parseRuleLocally,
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

  it("offline: a fresh sample has no plan until Solve, like the server", async () => {
    resetMockState();
    const cfg = { offlineDemo: true, mockDelayMs: 0 };
    const { weddingId } = await createSample("lawn_tent", cfg);
    await expect(getPlan(weddingId, cfg)).rejects.toMatchObject({
      status: 404,
    });
    expect(await seat(weddingId, "kamla", cfg)).toEqual([]);
    const plan = await solve(weddingId, cfg);
    expect((await getPlan(weddingId, cfg)).version).toBe(plan.version);
  });

  it("offline: reasons follow a pinned move instead of the bundle's old table", async () => {
    resetMockState();
    const cfg = { offlineDemo: true, mockDelayMs: 0 };
    const { weddingId } = await createSample("lawn_tent", cfg);
    const plan = await solve(weddingId, cfg);
    const from = plan.assignments.G001;
    expect((await explain(weddingId, "G001", cfg)).reasons[0]).toMatch(
      new RegExp(`^Table ${from} `),
    );
    const to = from === "T11" ? "T12" : "T11";
    await lock(weddingId, "G001", to, cfg);
    const after = await explain(weddingId, "G001", cfg);
    expect(after.tableId).toBe(to);
    expect(after.reasons[0]).toMatch(new RegExp(`^Table ${to} `));
  });

  it("offline and mocks: the rule reader reads the sentence, not a fixed answer", async () => {
    resetMockState();
    const cfg = { offlineDemo: true, useMocks: true, mockDelayMs: 0 };
    const { weddingId } = await createSample("lawn_tent", cfg);
    const apart = await parseRule(
      weddingId,
      "Keep Raju Verma away from Mohan Verma",
      cfg,
    );
    expect(apart.rule).toMatchObject({
      type: "keep_apart",
      guestIds: ["G002", "G117"],
    });
    const other = await parseRule(
      weddingId,
      "keep kamla devi sharma apart from G002.",
      cfg,
    );
    expect(other.rule.guestIds).toEqual(["G001", "G002"]);
    const together = await parseRule(
      weddingId,
      "Seat Raju Verma next to Mohan Verma",
      cfg,
    );
    expect(together.rule.type).toBe("keep_together");
    await expect(
      parseRule(weddingId, "Seat everyone nicely", cfg),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it("parseRuleLocally refuses unknown, repeated and ambiguous names", () => {
    const g = (guest_id: string, name: string) => ({
      guest_id,
      name,
      family_group: "F_1",
      side: "bride" as const,
      age_group: "adult" as const,
      wheelchair: "no" as const,
      keep_apart_with: "",
      rsvp: "yes" as const,
    });
    const guests = [
      g("G1", "Asha Rao"),
      g("G2", "Asha Rao"),
      g("G3", "Mohan Iyer"),
    ];
    expect(
      parseRuleLocally("Keep Asha Rao away from Mohan Iyer", guests),
    ).toBeNull();
    expect(
      parseRuleLocally("Keep Nobody away from Mohan Iyer", guests),
    ).toBeNull();
    expect(parseRuleLocally("Keep G3 away from Mohan Iyer", guests)).toBeNull();
    expect(
      parseRuleLocally("Keep G1 away from Mohan Iyer", guests)?.guestIds,
    ).toEqual(["G1", "G3"]);
  });

  it("retries a busy (503/429) seat lookup, but never a solve", async () => {
    const busy = () => new Response("{}", { status: 503 });
    const ok = () =>
      new Response(JSON.stringify([{ name: "Asha", tableId: "T1" }]));
    const cfg = {
      useMocks: false,
      offlineDemo: false,
      baseUrl: "https://api.example.com",
      retryDelaysMs: [1, 1],
    };
    const seatFetch = vi
      .fn()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(ok());
    await expect(
      seat("w_1", "As", {
        ...cfg,
        fetchFn: seatFetch as unknown as typeof fetch,
      }),
    ).resolves.toEqual([{ name: "Asha", tableId: "T1" }]);
    expect(seatFetch).toHaveBeenCalledTimes(3);

    const solveFetch = vi.fn().mockResolvedValue(busy());
    await expect(
      solve("w_1", { ...cfg, fetchFn: solveFetch as unknown as typeof fetch }),
    ).rejects.toThrow(/busy/);
    expect(solveFetch).toHaveBeenCalledTimes(1);
  });
});

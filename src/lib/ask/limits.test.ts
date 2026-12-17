import { describe, expect, it } from "vitest";
import { createBudget, createRateLimiter, estimateCostUsd } from "@/lib/ask/limits";

const HAIKU = { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 };

describe("limits", () => {
  it("rate limiter allows `limit` calls per window then blocks", () => {
    let t = 0;
    const allow = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    expect([allow("a"), allow("a"), allow("a")]).toEqual([true, true, false]);
    expect(allow("b")).toBe(true);
    t = 1001;
    expect(allow("a")).toBe(true);
  });

  it("budget blocks once the day's spend is reached and resets the next UTC day", () => {
    let t = Date.UTC(2026, 11, 17, 10);
    const b = createBudget({ dailyUsd: 0.001, now: () => t });
    expect(b.canSpend()).toBe(true);
    b.record(0.001);
    expect(b.canSpend()).toBe(false);
    t = Date.UTC(2026, 11, 18, 0, 1);
    expect(b.canSpend()).toBe(true);
  });

  it("prices usage per MTok, and returns null when the price is unknown", () => {
    expect(estimateCostUsd({ input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }, HAIKU)).toBeCloseTo(0.10);
    expect(estimateCostUsd({ input: 0, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000 }, HAIKU)).toBeCloseTo(0.50 + 0.01 + 0.125);
    expect(estimateCostUsd({ input: 5, output: 5, cacheRead: 0, cacheWrite: 0 }, null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { experiences } from "@/data/portfolio";

describe("experiences", () => {
  it.each(experiences.map((e) => [e.company, e] as const))("%s has an outcome headline and 2–3 stats", (_, e) => {
    expect(e.headline.length).toBeGreaterThan(10);
    expect(e.headline.length).toBeLessThanOrEqual(80);
    expect(e.stats.length).toBeGreaterThanOrEqual(2);
    expect(e.stats.length).toBeLessThanOrEqual(3);
    for (const s of e.stats) {
      expect(s.value).toMatch(/\d/);
      expect(s.label.length).toBeLessThanOrEqual(40);
    }
  });
});

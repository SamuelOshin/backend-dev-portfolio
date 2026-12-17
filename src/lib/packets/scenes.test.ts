import { describe, expect, it } from "vitest";
import { sceneForSection, targetPositions } from "@/lib/packets/scenes";

describe("packet scenes", () => {
  it("maps sections to scenes", () => {
    expect(sceneForSection("home")).toBe("scatter");
    expect(sceneForSection("systems")).toBe("pipeline");
    expect(sceneForSection("experience")).toBe("converge");
    expect(sceneForSection("projects")).toBe("grid");
    expect(sceneForSection("contact")).toBe("drift");
  });

  it.each(["scatter", "pipeline", "converge", "grid", "drift", "thinking"] as const)("%s is deterministic and in bounds", (s) => {
    const a = targetPositions(s, 160, 1200, 800, 7);
    const b = targetPositions(s, 160, 1200, 800, 7);
    expect(a).toEqual(b);
    expect(a.length).toBe(320);
    for (let i = 0; i < a.length; i += 2) {
      expect(a[i]).toBeGreaterThanOrEqual(0);
      expect(a[i]).toBeLessThanOrEqual(1200);
      expect(a[i + 1]).toBeGreaterThanOrEqual(0);
      expect(a[i + 1]).toBeLessThanOrEqual(800);
    }
  });

  it("converge clusters every point near its centre", () => {
    const p = targetPositions("converge", 100, 1000, 800, 1);
    for (let i = 0; i < p.length; i += 2) expect(Math.hypot(p[i] - 720, p[i + 1] - 400)).toBeLessThanOrEqual(96 + 1e-6);
  });

  it("pipeline puts every point on one of 5 lanes", () => {
    const p = targetPositions("pipeline", 100, 1000, 800, 3);
    const lanes = [0, 1, 2, 3, 4].map((k) => 1000 * (0.15 + 0.175 * k));
    for (let i = 0; i < p.length; i += 2) expect(lanes.some((x) => Math.abs(p[i] - x) < 1e-3)).toBe(true);
  });
});

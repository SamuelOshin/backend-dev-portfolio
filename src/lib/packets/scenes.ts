// Pure scene math for the PacketField background: where each "request packet"
// wants to be for a given section. Deterministic for the same inputs.

export type Scene = "scatter" | "pipeline" | "converge" | "grid" | "drift" | "thinking";

const SECTION_SCENES: Record<string, Scene> = {
  home: "scatter",
  systems: "pipeline",
  experience: "converge",
  projects: "grid",
};

export function sceneForSection(id: string): Scene {
  return SECTION_SCENES[id] ?? "drift";
}

/** Seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PIPELINE_LANES = 5;
export const laneX = (k: number, w: number) => w * (0.15 + 0.175 * k);

// Neurons per layer in the "thinking" pattern.
const THINKING_LAYERS = [5, 7, 4];

/** Target (x, y) pairs for n packets, every point within [0,w]×[0,h]. */
export function targetPositions(scene: Scene, n: number, w: number, h: number, seed: number): Float32Array {
  const out = new Float32Array(n * 2);
  const rand = mulberry32(seed * 7919 + scene.length * 131 + scene.charCodeAt(0));
  const set = (i: number, x: number, y: number) => {
    out[i * 2] = Math.min(w, Math.max(0, x));
    out[i * 2 + 1] = Math.min(h, Math.max(0, y));
  };

  switch (scene) {
    case "scatter": {
      // Loose field, denser to the right of the hero text.
      for (let i = 0; i < n; i++) {
        const x = w * (0.05 + 0.9 * Math.pow(rand(), 0.7));
        set(i, x, h * (0.05 + 0.9 * rand()));
      }
      break;
    }
    case "pipeline": {
      for (let i = 0; i < n; i++) set(i, laneX(i % PIPELINE_LANES, w), h * rand());
      break;
    }
    case "converge": {
      const cx = 0.72 * w;
      const cy = 0.5 * h;
      const r = Math.min(w, h) * 0.12;
      for (let i = 0; i < n; i++) {
        const rr = r * Math.sqrt(rand());
        const a = rand() * Math.PI * 2;
        set(i, cx + rr * Math.cos(a), cy + rr * Math.sin(a));
      }
      break;
    }
    case "grid": {
      const cols = Math.max(1, Math.round(Math.sqrt((n * w) / h)));
      const rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) {
        const c = i % cols;
        const r = Math.floor(i / cols);
        set(i, w * (0.08 + (0.84 * (c + 0.5)) / cols), h * (0.08 + (0.84 * (r + 0.5)) / rows));
      }
      break;
    }
    case "drift": {
      // Sparse, low on the screen so text stays clear.
      for (let i = 0; i < n; i++) set(i, w * rand(), h * (0.35 + 0.65 * Math.pow(rand(), 0.6)));
      break;
    }
    case "thinking": {
      // A small neural net on the right: points gather on the nodes of 3 layers.
      const nodes: [number, number][] = [];
      THINKING_LAYERS.forEach((count, l) => {
        for (let j = 0; j < count; j++) nodes.push([w * (0.56 + 0.16 * l), h * (0.5 + (j - (count - 1) / 2) * 0.09)]);
      });
      const jitter = Math.min(w, h) * 0.012;
      for (let i = 0; i < n; i++) {
        const [x, y] = nodes[i % nodes.length];
        const a = rand() * Math.PI * 2;
        const rr = jitter * rand();
        set(i, x + rr * Math.cos(a), y + rr * Math.sin(a));
      }
      break;
    }
  }
  return out;
}

/** Node centres of the thinking pattern, for drawing its links. */
export function thinkingNodes(w: number, h: number): [number, number][][] {
  return THINKING_LAYERS.map((count, l) =>
    Array.from({ length: count }, (_, j) => [w * (0.56 + 0.16 * l), h * (0.5 + (j - (count - 1) / 2) * 0.09)] as [number, number])
  );
}

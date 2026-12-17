// Best-effort, in-memory cost controls. They reset on cold starts; the hard cap
// is the spend limit on the provider account.

import type { PricePerMTok, Usage } from "@/lib/ask/providers/types";

/** Sliding window: at most `limit` calls per key within `windowMs`. */
export function createRateLimiter({ limit, windowMs, now = Date.now }: { limit: number; windowMs: number; now?: () => number }) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((at) => t - at < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.every((at) => t - at >= windowMs)) hits.delete(k);
    }
    return true;
  };
}

/** Daily spend counter that resets at 00:00 UTC. */
export function createBudget({ dailyUsd, now = Date.now }: { dailyUsd: number; now?: () => number }) {
  let day = "";
  let spent = 0;
  const roll = () => {
    const d = new Date(now()).toISOString().slice(0, 10);
    if (d !== day) {
      day = d;
      spent = 0;
    }
  };
  return {
    canSpend(): boolean {
      roll();
      return spent < dailyUsd;
    },
    record(usd: number): void {
      roll();
      spent += usd;
    },
  };
}

export function estimateCostUsd(u: Usage, price: PricePerMTok | null): number | null {
  if (!price) return null;
  return (u.input * price.input + u.output * price.output + u.cacheRead * price.cacheRead + u.cacheWrite * price.cacheWrite) / 1_000_000;
}

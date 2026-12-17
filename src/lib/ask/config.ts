import type { PricePerMTok } from "@/lib/ask/providers/types";

export const ASK_LIMITS = {
  maxChars: 500,
  maxHistory: 8,
  perIp: 10,
  windowMs: 600_000,
  dailyBudgetUsd: 1.0,
  maxTurns: 3,
  maxTokens: 1024,
} as const;

export const CLAUDE_DEFAULT_MODEL = "claude-haiku-5-5";

/** USD per million tokens. A model missing here has an unknown cost. */
export const CLAUDE_PRICES: Record<string, PricePerMTok> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 },
};

// The NDJSON events /api/ask streams to the console, one JSON object per line.

import type { PageAction } from "@/lib/ask/actions";
import type { ChatMessage, Usage } from "@/lib/ask/providers/types";

export type FallbackReason = "not_configured" | "rate_limited" | "budget" | "refusal" | "error";

export type AskEvent =
  | { type: "action"; action: PageAction; label: string }
  | { type: "sources"; sources: { id: string; source: string; href?: string }[] }
  | { type: "text"; text: string }
  | { type: "done"; ms: number; provider: "claude" | "openrouter"; model: string; usage: Usage; costUsd: number | null }
  | { type: "fallback"; reason: FallbackReason };

export type AskRequest = { messages: ChatMessage[] };

export function encodeEvent(e: AskEvent): string {
  return JSON.stringify(e) + "\n";
}

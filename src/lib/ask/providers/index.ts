// Picks the Ask provider from server settings. No silent switch between
// providers: a provider that isn't fully configured gives null.

import Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { CLAUDE_DEFAULT_MODEL } from "@/lib/ask/config";
import { createClaudeProvider } from "@/lib/ask/providers/claude";
import type { AskProvider } from "@/lib/ask/providers/types";

export function getProvider(
  env: Record<string, string | undefined>,
  deps: { anthropic?: Pick<Anthropic, "messages">; openai?: Pick<OpenAI, "chat"> } = {}
): AskProvider | null {
  const which = env.ASK_PROVIDER || "openrouter";

  if (which === "claude") {
    if (!env.ANTHROPIC_API_KEY) return null;
    const client = deps.anthropic ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    return createClaudeProvider({ client, model: env.ASK_CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL });
  }

  if (which === "openrouter") {
    // Wired in Task 7.
    return null;
  }

  return null;
}

// Picks the Ask provider from server settings. No silent switch between
// providers: a provider that isn't fully configured gives null.

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { CLAUDE_DEFAULT_MODEL } from "@/lib/ask/config";
import { createClaudeProvider } from "@/lib/ask/providers/claude";
import { createOpenRouterProvider, OPENROUTER_BASE_URL } from "@/lib/ask/providers/openrouter";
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
    // No default model: free models come and go, so the id is always a setting.
    if (!env.OPENROUTER_API_KEY || !env.ASK_OPENROUTER_MODEL) return null;
    const client = deps.openai ?? new OpenAI({ apiKey: env.OPENROUTER_API_KEY, baseURL: OPENROUTER_BASE_URL });
    return createOpenRouterProvider({ client, model: env.ASK_OPENROUTER_MODEL });
  }

  return null;
}

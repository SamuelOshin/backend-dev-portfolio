// OpenRouter adapter over the OpenAI-compatible Chat Completions API. The SDK's
// stream helper assembles streamed tool-call fragments, so there is no SSE parsing here.

import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import { ASK_LIMITS } from "@/lib/ask/config";
import { RATE_LIMIT_RETRY_DELAY_MS, retryOnRateLimit } from "@/lib/ask/providers/retry";
import { ProviderRateLimitError, type AskProvider, type TurnResult } from "@/lib/ask/providers/types";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

const STOP: Record<string, TurnResult["stop"]> = {
  stop: "end",
  tool_calls: "tool_use",
  length: "max_tokens",
  content_filter: "refusal",
  // OpenRouter reports a mid-stream failure as HTTP 200 with finish_reason "error".
  error: "error",
};

function parseArgs(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function createOpenRouterProvider(o: { client: Pick<OpenAI, "chat">; model: string; retryDelayMs?: number }): AskProvider {
  const { client, model, retryDelayMs = RATE_LIMIT_RETRY_DELAY_MS } = o;
  return {
    id: "openrouter",
    model,
    price: model.endsWith(":free") ? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } : null,
    start({ system, tools, messages }) {
      const fnTools: ChatCompletionTool[] = tools.map((s) => ({
        type: "function",
        function: { name: s.name, description: s.description, parameters: s.parameters },
      }));
      const history: ChatCompletionMessageParam[] = [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role, content: m.content }))];

      // One model call. History changes only after a call succeeds, so a retry resends the same request.
      const attemptTurn = async (onText: (t: string) => void): Promise<TurnResult> => {
        let completion: ChatCompletion;
        try {
          const stream = client.chat.completions.stream({
            model,
            max_tokens: ASK_LIMITS.maxTokens,
            messages: history,
            tools: fnTools,
            stream_options: { include_usage: true },
          });
          stream.on("content", (delta) => onText(delta));
          completion = await stream.finalChatCompletion();
        } catch (e) {
          if (e instanceof OpenAI.APIError && e.status === 429) throw new ProviderRateLimitError(e.message);
          throw e;
        }
        const choice = completion.choices[0];
        const message = choice?.message;
        if (message) history.push(message as ChatCompletionMessageParam);
        const calls = (message?.tool_calls ?? []).filter((c) => c.type === "function");
        return {
          stop: STOP[choice?.finish_reason ?? ""] ?? "end",
          toolCalls: calls.map((c) => ({ id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) })),
          usage: {
            input: completion.usage?.prompt_tokens ?? 0,
            output: completion.usage?.completion_tokens ?? 0,
            cacheRead: 0,
            cacheWrite: 0,
          },
        };
      };

      return {
        turn(onText) {
          return retryOnRateLimit(attemptTurn, onText, retryDelayMs);
        },
        addToolResults(results) {
          for (const r of results) {
            history.push({ role: "tool", tool_call_id: r.id, content: r.isError ? `ERROR: ${r.content}` : r.content });
          }
        },
      };
    },
  };
}

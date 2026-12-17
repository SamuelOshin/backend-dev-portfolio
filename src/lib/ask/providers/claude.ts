// Claude adapter: adaptive thinking, low effort, a cached system prompt and
// eager tool-input streaming. The session owns Claude's native message list.

import Anthropic from "@anthropic-ai/sdk";
import { ASK_LIMITS, CLAUDE_PRICES } from "@/lib/ask/config";
import { RATE_LIMIT_RETRY_DELAY_MS, retryOnRateLimit } from "@/lib/ask/providers/retry";
import { ProviderRateLimitError, type AskProvider, type TurnResult } from "@/lib/ask/providers/types";

const STOP: Record<string, TurnResult["stop"]> = {
  end_turn: "end",
  tool_use: "tool_use",
  max_tokens: "max_tokens",
  refusal: "refusal",
};

export function createClaudeProvider(o: { client: Pick<Anthropic, "messages">; model: string; retryDelayMs?: number }): AskProvider {
  const { client, model, retryDelayMs = RATE_LIMIT_RETRY_DELAY_MS } = o;
  return {
    id: "claude",
    model,
    price: CLAUDE_PRICES[model] ?? null,
    start({ system, tools, messages }) {
      // Built once so they stay byte-identical across turns (prompt caching).
      const systemBlocks: Anthropic.TextBlockParam[] = [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];
      const claudeTools: Anthropic.Tool[] = tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters as Anthropic.Tool.InputSchema,
        eager_input_streaming: true,
      }));
      const history: Anthropic.MessageParam[] = messages.map((m) => ({ role: m.role, content: m.content }));

      // One model call. History changes only after a call succeeds, so a retry resends the same request.
      const attemptTurn = async (onText: (t: string) => void): Promise<TurnResult> => {
        let message: Anthropic.Message;
        try {
          const stream = client.messages.stream({
            model,
            max_tokens: ASK_LIMITS.maxTokens,
            thinking: { type: "adaptive" },
            output_config: { effort: "low" },
            system: systemBlocks,
            tools: claudeTools,
            messages: history,
          });
          stream.on("text", (t) => onText(t));
          message = await stream.finalMessage();
        } catch (e) {
          if (e instanceof Anthropic.RateLimitError) throw new ProviderRateLimitError(e.message);
          throw e;
        }
        history.push({ role: "assistant", content: message.content });
        return {
          stop: STOP[message.stop_reason ?? ""] ?? "end",
          toolCalls: message.content
            .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
            .map((b) => ({ id: b.id, name: b.name, input: b.input ?? null })),
          usage: {
            input: message.usage.input_tokens,
            output: message.usage.output_tokens,
            cacheRead: message.usage.cache_read_input_tokens ?? 0,
            cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
          },
        };
      };

      return {
        turn(onText) {
          return retryOnRateLimit(attemptTurn, onText, retryDelayMs);
        },
        addToolResults(results) {
          history.push({
            role: "user",
            content: results.map((r) => ({
              type: "tool_result" as const,
              tool_use_id: r.id,
              content: r.content,
              ...(r.isError ? { is_error: true } : {}),
            })),
          });
        },
      };
    },
  };
}

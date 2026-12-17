import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createClaudeProvider } from "@/lib/ask/providers/claude";
import { ProviderRateLimitError, type ToolSpec } from "@/lib/ask/providers/types";

const TOOLS: ToolSpec[] = [{ name: "fly_to", description: "Scroll", parameters: { type: "object", properties: { section: { type: "string" } }, required: ["section"] } }];

function msg(content: unknown[], stop_reason: string, usage: Record<string, number> = {}) {
  return { id: "m", type: "message", role: "assistant", model: "x", content, stop_reason, usage: { input_tokens: 10, output_tokens: 5, ...usage } };
}

function fakeClient(replies: (unknown | Error)[]) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    messages: {
      stream(params: Record<string, unknown>) {
        calls.push(structuredClone(params));
        const reply = replies[calls.length - 1];
        const handlers: Record<string, (t: string) => void> = {};
        return {
          on(evt: string, cb: (t: string) => void) {
            handlers[evt] = cb;
            return this;
          },
          async finalMessage() {
            if (reply instanceof Error) throw reply;
            if (reply && typeof reply === "object" && "partial" in reply) {
              const r = reply as { partial: string; error: Error };
              handlers.text?.(r.partial);
              throw r.error;
            }
            for (const b of (reply as { content: { type: string; text?: string }[] }).content) if (b.type === "text") handlers.text?.(b.text!);
            return reply;
          },
        };
      },
    },
  } as unknown as Pick<Anthropic, "messages">;
  return { client, calls };
}

const start = (client: Pick<Anthropic, "messages">) =>
  createClaudeProvider({ client, model: "claude-haiku-5-5" , retryDelayMs: 0 }).start({ system: "SYS", tools: TOOLS, messages: [{ role: "user", content: "hi" }] });

describe("createClaudeProvider", () => {
  it("sends adaptive thinking, low effort, cached system and eager tools", async () => {
    const { client, calls } = fakeClient([msg([{ type: "text", text: "a" }], "end_turn")]);
    await start(client).turn(() => {});
    const p = calls[0] as { thinking: unknown; output_config: unknown; system: { cache_control: unknown }[]; tools: { eager_input_streaming?: boolean }[]; max_tokens: number };
    expect(p.thinking).toEqual({ type: "adaptive" });
    expect(p.output_config).toEqual({ effort: "low" });
    expect(p.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(p.tools.every((t) => t.eager_input_streaming === true)).toBe(true);
    expect(p.max_tokens).toBe(1024);
    expect(p).not.toHaveProperty("tool_choice");
    expect(p).not.toHaveProperty("temperature");
  });

  it("keeps system and tools byte-identical across turns and appends assistant content unchanged", async () => {
    const turn1 = msg([{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id: "t1", name: "fly_to", input: { section: "experience" } }], "tool_use");
    const { client, calls } = fakeClient([turn1, msg([{ type: "text", text: "done" }], "end_turn")]);
    const s = start(client);
    const r1 = await s.turn(() => {});
    expect(r1.stop).toBe("tool_use");
    expect(r1.toolCalls).toEqual([{ id: "t1", name: "fly_to", input: { section: "experience" } }]);
    s.addToolResults([{ id: "t1", content: "done", isError: false }]);
    await s.turn(() => {});
    const [c0, c1] = calls as { system: unknown; tools: unknown; messages: { role: string; content: unknown }[] }[];
    expect(JSON.stringify(c0.system)).toBe(JSON.stringify(c1.system));
    expect(JSON.stringify(c0.tools)).toBe(JSON.stringify(c1.tools));
    expect(c1.messages.at(-2)).toEqual({ role: "assistant", content: turn1.content });
    const last = c1.messages.at(-1)!;
    expect(last.role).toBe("user");
    expect((last.content as { type: string }[]).every((b) => b.type === "tool_result")).toBe(true);
  });

  it("maps stop reasons and usage", async () => {
    const { client } = fakeClient([msg([], "refusal", { cache_read_input_tokens: 120, cache_creation_input_tokens: 7 })]);
    const texts: string[] = [];
    const r = await start(client).turn((t) => texts.push(t));
    expect(r.stop).toBe("refusal");
    expect(r.usage).toEqual({ input: 10, output: 5, cacheRead: 120, cacheWrite: 7 });
  });

  it("retries once after a 429 and then succeeds", async () => {
    const { client, calls } = fakeClient([new Anthropic.RateLimitError(429, { type: "error" }, "rate limited", new Headers()), msg([{ type: "text", text: "ok" }], "end_turn")]);
    const texts: string[] = [];
    const r = await start(client).turn((t) => texts.push(t));
    expect(calls).toHaveLength(2);
    expect(r.stop).toBe("end");
    expect(texts).toEqual(["ok"]);
  });

  it("throws ProviderRateLimitError after a second 429, with no third call", async () => {
    const { client, calls } = fakeClient([new Anthropic.RateLimitError(429, { type: "error" }, "rate limited", new Headers()), new Anthropic.RateLimitError(429, { type: "error" }, "rate limited", new Headers()), msg([{ type: "text", text: "ok" }], "end_turn")]);
    await expect(start(client).turn(() => {})).rejects.toBeInstanceOf(ProviderRateLimitError);
    expect(calls).toHaveLength(2);
  });

  it("does not retry a 429 that arrives after text has streamed", async () => {
    const { client, calls } = fakeClient([{ partial: "He bu", error: new Anthropic.RateLimitError(429, { type: "error" }, "rate limited", new Headers()) }, msg([{ type: "text", text: "ok" }], "end_turn")]);
    const texts: string[] = [];
    await expect(start(client).turn((t) => texts.push(t))).rejects.toBeInstanceOf(ProviderRateLimitError);
    expect(calls).toHaveLength(1);
    expect(texts).toEqual(["He bu"]);
  });

  it("does not retry other errors", async () => {
    const { client, calls } = fakeClient([new Error("boom"), msg([{ type: "text", text: "ok" }], "end_turn")]);
    await expect(start(client).turn(() => {})).rejects.toThrow("boom");
    expect(calls).toHaveLength(1);
  });
});

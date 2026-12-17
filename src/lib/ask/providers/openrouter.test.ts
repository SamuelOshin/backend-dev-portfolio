import OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { createOpenRouterProvider } from "@/lib/ask/providers/openrouter";
import { ProviderRateLimitError, type ToolSpec } from "@/lib/ask/providers/types";

const SYSTEM = "SYS";
const TOOLS: ToolSpec[] = [{ name: "fly_to", description: "Scroll", parameters: { type: "object", properties: { section: { type: "string" } } } }];

type Msg = { content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] };
function completion(message: Msg, finish_reason: string) {
  return {
    id: "c",
    object: "chat.completion",
    created: 0,
    model: "x/y:free",
    choices: [{ index: 0, finish_reason, message: { role: "assistant", refusal: null, ...message } }],
    usage: { prompt_tokens: 50, completion_tokens: 7, total_tokens: 57 },
  };
}

function fakeClient(replies: (unknown | Error)[]) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    chat: {
      completions: {
        stream(params: Record<string, unknown>) {
          calls.push(structuredClone(params));
          const reply = replies[calls.length - 1];
          const handlers: Record<string, (d: string) => void> = {};
          return {
            on(evt: string, cb: (d: string) => void) {
              handlers[evt] = cb;
              return this;
            },
            async finalChatCompletion() {
              if (reply instanceof Error) throw reply;
              const text = (reply as { choices: { message: Msg }[] }).choices[0].message.content;
              if (text) handlers.content?.(text);
              return reply;
            },
          };
        },
      },
    },
  } as unknown as Pick<OpenAI, "chat">;
  return { client, calls };
}

const start = (client: Pick<OpenAI, "chat">) =>
  createOpenRouterProvider({ client, model: "x/y:free" }).start({ system: SYSTEM, tools: TOOLS, messages: [{ role: "user", content: "hi" }] });

const toolTurn = (args: string) =>
  completion({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "fly_to", arguments: args } }] }, "tool_calls");

describe("createOpenRouterProvider", () => {
  it("sends the system prompt first and tools as functions on every turn", async () => {
    const { client, calls } = fakeClient([toolTurn('{"section":"experience"}'), completion({ content: "ok" }, "stop")]);
    const s = start(client);
    await s.turn(() => {});
    s.addToolResults([{ id: "c1", content: "done", isError: false }]);
    const texts: string[] = [];
    await s.turn((t) => texts.push(t));
    const [c0, c1] = calls as { messages: unknown[]; tools: { type: string }[]; max_tokens: number }[];
    expect(c0.messages[0]).toEqual({ role: "system", content: SYSTEM });
    expect(c0.tools[0].type).toBe("function");
    expect(c1.tools).toEqual(c0.tools);
    expect(c0.max_tokens).toBe(1024);
    expect(c0).not.toHaveProperty("tool_choice");
    expect(c0).not.toHaveProperty("temperature");
    expect(texts).toEqual(["ok"]);
  });

  it("parses tool calls and sends results back as role:tool messages", async () => {
    const t1 = toolTurn('{"section":"experience"}');
    const { client, calls } = fakeClient([t1, completion({ content: "ok" }, "stop")]);
    const s = start(client);
    const r = await s.turn(() => {});
    expect(r.stop).toBe("tool_use");
    expect(r.toolCalls).toEqual([{ id: "c1", name: "fly_to", input: { section: "experience" } }]);
    s.addToolResults([{ id: "c1", content: "done", isError: false }]);
    await s.turn(() => {});
    const msgs = (calls[1] as { messages: unknown[] }).messages;
    expect(msgs.at(-2)).toEqual(t1.choices[0].message);
    expect(msgs.at(-1)).toEqual({ role: "tool", tool_call_id: "c1", content: "done" });
  });

  it("prefixes error tool results", async () => {
    const { client, calls } = fakeClient([toolTurn("{}"), completion({ content: "ok" }, "stop")]);
    const s = start(client);
    await s.turn(() => {});
    s.addToolResults([{ id: "c1", content: "invalid input", isError: true }]);
    await s.turn(() => {});
    expect((calls[1] as { messages: unknown[] }).messages.at(-1)).toEqual({ role: "tool", tool_call_id: "c1", content: "ERROR: invalid input" });
  });

  it("returns input null for unparseable arguments", async () => {
    const { client } = fakeClient([toolTurn('{"section":')]);
    const r = await start(client).turn(() => {});
    expect(r.toolCalls[0].input).toBeNull();
  });

  it("maps finish reasons, including the mid-stream error, and usage", async () => {
    const cases = { stop: "end", length: "max_tokens", content_filter: "refusal", error: "error", other: "end" } as const;
    for (const [reason, stop] of Object.entries(cases)) {
      const { client } = fakeClient([completion({ content: "x" }, reason)]);
      const r = await start(client).turn(() => {});
      expect(r.stop).toBe(stop);
      expect(r.usage).toEqual({ input: 50, output: 7, cacheRead: 0, cacheWrite: 0 });
    }
  });

  it("throws ProviderRateLimitError on a 429", async () => {
    const err = new OpenAI.APIError(429, { message: "rate limited" }, "rate limited", new Headers());
    const { client } = fakeClient([err]);
    await expect(start(client).turn(() => {})).rejects.toBeInstanceOf(ProviderRateLimitError);
  });

  it("prices :free models at zero and others as unknown", () => {
    const { client } = fakeClient([]);
    expect(createOpenRouterProvider({ client, model: "x/y:free" }).price).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    expect(createOpenRouterProvider({ client, model: "x/y" }).price).toBeNull();
  });
});

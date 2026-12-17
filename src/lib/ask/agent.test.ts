import { describe, expect, it } from "vitest";
import { runAskAgent } from "@/lib/ask/agent";
import type { AskEvent } from "@/lib/ask/protocol";
import type { AskProvider, ChatMessage, ToolSpec, TurnResult, Usage } from "@/lib/ask/providers/types";

const U: Usage = { input: 100, output: 20, cacheRead: 0, cacheWrite: 0 };
type Step = Partial<TurnResult> & { text?: string };

function fakeProvider(script: Step[], price: AskProvider["price"] = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 }) {
  const rec = {
    start: null as null | { system: string; tools: ToolSpec[]; messages: ChatMessage[] },
    toolResults: [] as { id: string; content: string; isError: boolean }[][],
    turns: 0,
  };
  const provider: AskProvider = {
    id: "claude",
    model: "fake-model",
    price,
    start(o) {
      rec.start = o;
      return {
        async turn(onText) {
          const s = script[Math.min(rec.turns, script.length - 1)];
          rec.turns++;
          if (s.text) onText(s.text);
          return { stop: s.stop ?? "end", toolCalls: s.toolCalls ?? [], usage: s.usage ?? U };
        },
        addToolResults(r) {
          rec.toolResults.push(r);
        },
      };
    },
  };
  return { provider, rec };
}

async function run(provider: AskProvider, messages: ChatMessage[] = [{ role: "user", content: "What did you build at CR8US?" }], maxTurns?: number) {
  const events: AskEvent[] = [];
  const result = await runAskAgent({ provider, messages, postSlugs: ["hello-world"], emit: (e) => events.push(e), maxTurns, now: () => 0 });
  return { events, result };
}

describe("runAskAgent", () => {
  it("emits sources, then actions, then text, then done; returns all tool results in one call", async () => {
    const { provider, rec } = fakeProvider([
      { stop: "tool_use", toolCalls: [{ id: "t1", name: "fly_to", input: { section: "experience" } }] },
      { text: "Yes [c:exp-0]", stop: "end" },
    ]);
    const { events } = await run(provider);
    expect(events.map((e) => e.type)).toEqual(["sources", "action", "text", "done"]);
    expect(rec.toolResults).toEqual([[{ id: "t1", content: "done", isError: false }]]);
  });

  it("never emits an action for input outside the enums or unparseable input, and marks it isError", async () => {
    const { provider, rec } = fakeProvider([
      {
        stop: "tool_use",
        toolCalls: [
          { id: "a", name: "fly_to", input: { section: "admin" } },
          { id: "b", name: "fly_to", input: null },
        ],
      },
      { text: "ok", stop: "end" },
    ]);
    const { events } = await run(provider);
    expect(events.some((e) => e.type === "action")).toBe(false);
    expect(rec.toolResults[0].map((r) => r.isError)).toEqual([true, true]);
  });

  it("stops with fallback:refusal and fallback:error without a done event", async () => {
    for (const stop of ["refusal", "error"] as const) {
      const { provider } = fakeProvider([{ stop }]);
      const { events, result } = await run(provider);
      expect(events.at(-1)).toEqual({ type: "fallback", reason: stop });
      expect(events.some((e) => e.type === "done")).toBe(false);
      expect(result).toBeNull();
    }
  });

  it("caps the loop at maxTurns", async () => {
    const { provider, rec } = fakeProvider([{ stop: "tool_use", toolCalls: [{ id: "x", name: "fly_to", input: { section: "home" } }] }]);
    await run(provider);
    expect(rec.turns).toBe(3);
  });

  it("puts <context> only on the last user message", async () => {
    const { provider, rec } = fakeProvider([{ text: "hi", stop: "end" }]);
    await run(provider, [
      { role: "user", content: "Tell me about RAG" },
      { role: "assistant", content: "Sure." },
      { role: "user", content: "What did you build at CR8US?" },
    ]);
    const msgs = rec.start!.messages;
    expect(msgs[0].content).not.toContain("<context>");
    expect(msgs.at(-1)!.content.startsWith("<context>")).toBe(true);
    expect(msgs.at(-1)!.content).toContain("What did you build at CR8US?");
  });

  it("grounds a follow-up with the previous user question too", async () => {
    const { provider } = fakeProvider([{ text: "ok" }]);
    const { events } = await run(provider, [
      { role: "user", content: "Have you built AI agents?" },
      { role: "assistant", content: "Yes, PRRover [c:proj-2]." },
      { role: "user", content: "Which one is open source?" },
    ]);
    const sources = events.find((e) => e.type === "sources");
    expect(sources && sources.type === "sources" && sources.sources.map((s) => s.id)).toContain("cap-agents");
  });

  it("reports cost null when the provider price is null", async () => {
    const { provider } = fakeProvider([{ text: "hi", stop: "end" }], null);
    const { events } = await run(provider);
    const done = events.find((e) => e.type === "done");
    expect(done && done.type === "done" && done.costUsd).toBeNull();
  });
});

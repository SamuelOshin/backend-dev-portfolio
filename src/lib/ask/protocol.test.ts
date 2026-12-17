import { describe, expect, it } from "vitest";
import { encodeEvent, readAskEvents, StreamDroppedError, type AskEvent } from "@/lib/ask/protocol";

const enc = new TextEncoder();

function streamOf(parts: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      parts.forEach((p) => c.enqueue(enc.encode(p)));
      c.close();
    },
  });
}

function erroringStreamAfter(parts: string[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i < parts.length) c.enqueue(enc.encode(parts[i++]));
      else c.error(new Error("socket hang up"));
    },
  });
}

async function collect(gen: AsyncGenerator<AskEvent>): Promise<AskEvent[]> {
  const out: AskEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe("encodeEvent", () => {
  it("writes exactly one line, with inner newlines JSON-escaped", () => {
    const line = encodeEvent({ type: "text", text: "a\nb" });
    expect(line.endsWith("\n")).toBe(true);
    expect(line.split("\n")).toHaveLength(2);
    expect(JSON.parse(line)).toEqual({ type: "text", text: "a\nb" });
  });
});

describe("readAskEvents", () => {
  it("parses events split across chunk boundaries", async () => {
    const line = encodeEvent({ type: "text", text: "hello" });
    const events = await collect(readAskEvents(streamOf([line.slice(0, 5), line.slice(5) + encodeEvent({ type: "fallback", reason: "error" })])));
    expect(events.map((e) => e.type)).toEqual(["text", "fallback"]);
  });

  it("skips blank and unparseable lines, and reads a last line without a newline", async () => {
    const events = await collect(readAskEvents(streamOf(["\n", "not json\n", encodeEvent({ type: "text", text: "a" }), JSON.stringify({ type: "fallback", reason: "budget" })])));
    expect(events).toEqual([
      { type: "text", text: "a" },
      { type: "fallback", reason: "budget" },
    ]);
  });

  it("throws StreamDroppedError when the body errors mid-answer, after yielding what arrived", async () => {
    const events: AskEvent[] = [];
    await expect(
      (async () => {
        for await (const e of readAskEvents(erroringStreamAfter([encodeEvent({ type: "text", text: "par" })]))) events.push(e);
      })()
    ).rejects.toBeInstanceOf(StreamDroppedError);
    expect(events).toEqual([{ type: "text", text: "par" }]);
  });

  it("throws StreamDroppedError when the body ends cleanly before done or fallback", async () => {
    await expect(collect(readAskEvents(streamOf([encodeEvent({ type: "text", text: "par" })])))).rejects.toBeInstanceOf(StreamDroppedError);
  });
});

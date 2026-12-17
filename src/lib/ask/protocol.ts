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

/** The stream ended (or broke) before a done or fallback event arrived. */
export class StreamDroppedError extends Error {
  constructor(message = "connection dropped") {
    super(message);
    this.name = "StreamDroppedError";
  }
}

function parseLine(line: string): AskEvent | null {
  if (!line.trim()) return null;
  try {
    const e = JSON.parse(line) as AskEvent;
    return e && typeof e === "object" && typeof e.type === "string" ? e : null;
  } catch {
    return null;
  }
}

/** Reads NDJSON AskEvents, splitting lines across chunk boundaries. */
export async function* readAskEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AskEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const take = function* (lines: string[]) {
    for (const line of lines) {
      const e = parseLine(line);
      if (!e) continue;
      if (e.type === "done" || e.type === "fallback") finished = true;
      yield e;
    }
  };
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        throw new StreamDroppedError();
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      yield* take(lines);
    }
    buffer += decoder.decode();
    yield* take([buffer]);
    if (!finished) throw new StreamDroppedError();
  } finally {
    reader.releaseLock();
  }
}

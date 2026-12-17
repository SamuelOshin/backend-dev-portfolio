import { describe, expect, it } from "vitest";
import { encodeEvent } from "@/lib/ask/protocol";

describe("encodeEvent", () => {
  it("writes exactly one line, with inner newlines JSON-escaped", () => {
    const line = encodeEvent({ type: "text", text: "a\nb" });
    expect(line.endsWith("\n")).toBe(true);
    expect(line.split("\n")).toHaveLength(2);
    expect(JSON.parse(line)).toEqual({ type: "text", text: "a\nb" });
  });
});

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { getProvider } from "@/lib/ask/providers";

const fakeAnthropic = { messages: {} } as unknown as Pick<Anthropic, "messages">;

describe("getProvider", () => {
  it("defaults to openrouter and returns null when it isn't configured", () => {
    expect(getProvider({})).toBeNull();
  });

  it("returns the Claude provider with the default model and price", () => {
    const p = getProvider({ ASK_PROVIDER: "claude", ANTHROPIC_API_KEY: "test" }, { anthropic: fakeAnthropic });
    expect(p?.id).toBe("claude");
    expect(p?.model).toBe("claude-haiku-5-5");
    expect(p?.price?.input).toBe(0.10);
  });

  it("returns null for claude without a key and for unknown providers", () => {
    expect(getProvider({ ASK_PROVIDER: "claude" })).toBeNull();
    expect(getProvider({ ASK_PROVIDER: "gpt", ANTHROPIC_API_KEY: "test" })).toBeNull();
  });
});

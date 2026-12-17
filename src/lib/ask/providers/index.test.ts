import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { getProvider } from "@/lib/ask/providers";

const fakeAnthropic = { messages: {} } as unknown as Pick<Anthropic, "messages">;
const fakeOpenAI = { chat: {} } as unknown as Pick<OpenAI, "chat">;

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

  it("returns the OpenRouter provider only with both key and model", () => {
    expect(getProvider({ OPENROUTER_API_KEY: "test" })).toBeNull();
    expect(getProvider({ ASK_OPENROUTER_MODEL: "x/y:free" })).toBeNull();
    const p = getProvider({ OPENROUTER_API_KEY: "test", ASK_OPENROUTER_MODEL: "x/y:free" }, { openai: fakeOpenAI });
    expect(p?.id).toBe("openrouter");
    expect(p?.model).toBe("x/y:free");
  });
});

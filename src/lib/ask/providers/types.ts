// The only contract the Ask agent knows. Each adapter owns its provider's native
// message list, so the agent never touches a provider's message format.

export type ChatMessage = { role: "user" | "assistant"; content: string };

export interface ToolSpec {
  name: string;
  description: string;
  /** A JSON Schema object. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** null when the model's arguments didn't parse. */
  input: unknown;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface TurnResult {
  stop: "end" | "tool_use" | "max_tokens" | "refusal" | "error";
  toolCalls: ToolCall[];
  usage: Usage;
}

export interface ProviderSession {
  turn(onText: (t: string) => void): Promise<TurnResult>;
  addToolResults(r: { id: string; content: string; isError: boolean }[]): void;
}

export interface PricePerMTok {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface AskProvider {
  id: "claude" | "openrouter";
  model: string;
  /** null means the cost is unknown. */
  price: PricePerMTok | null;
  start(o: { system: string; tools: ToolSpec[]; messages: ChatMessage[] }): ProviderSession;
}

/** Adapters throw this on HTTP 429 so the route can answer with fallback:"rate_limited". */
export class ProviderRateLimitError extends Error {
  constructor(message = "provider rate limited") {
    super(message);
    this.name = "ProviderRateLimitError";
  }
}

// POST /api/ask: validates the question, applies the cost controls and streams
// the Ask agent's NDJSON events. Any problem ends in a fallback event, so the
// console can answer with the local retriever instead.

import { z } from "zod";
import { runAskAgent } from "@/lib/ask/agent";
import { ASK_LIMITS } from "@/lib/ask/config";
import { createBudget, createRateLimiter } from "@/lib/ask/limits";
import { encodeEvent, type AskEvent, type FallbackReason } from "@/lib/ask/protocol";
import { getProvider } from "@/lib/ask/providers";
import { ProviderRateLimitError, type Usage } from "@/lib/ask/providers/types";
import { getAllSlugs } from "@/lib/blog";

export const runtime = "nodejs";
// Free models with a 429 retry can take 30–40 s for a tool-using answer.
export const maxDuration = 60;

// Per server instance; reset on cold starts (best-effort, see the README).
const allow = createRateLimiter({ limit: ASK_LIMITS.perIp, windowMs: ASK_LIMITS.windowMs });
const budget = createBudget({ dailyUsd: ASK_LIMITS.dailyBudgetUsd });

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(50),
});

const NDJSON_HEADERS = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" };

function fallbackResponse(reason: FallbackReason): Response {
  log({ ms: 0, reason });
  return new Response(encodeEvent({ type: "fallback", reason }), { headers: NDJSON_HEADERS });
}

/** Never logs the question text. */
function log(entry: { ms: number; provider?: string; model?: string; usage?: Usage; costUsd?: number | null; reason?: FallbackReason; status?: number; errorType?: string; errorMessage?: string }) {
  console.info("[ask]", JSON.stringify(entry));
}

function badRequest(error: string): Response {
  return Response.json({ error }, { status: 400, headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return badRequest("Send a JSON body with a messages array.");
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return badRequest("Send a JSON body with a messages array.");
  const last = parsed.data.messages.at(-1)!;
  if (last.role !== "user") return badRequest("The last message must be your question.");
  if (last.content.length > ASK_LIMITS.maxChars) return badRequest(`Keep questions under ${ASK_LIMITS.maxChars} characters.`);
  const messages = parsed.data.messages.slice(-ASK_LIMITS.maxHistory);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (!allow(ip)) return fallbackResponse("rate_limited");

  const provider = getProvider(process.env);
  if (!provider) return fallbackResponse("not_configured");
  if (!budget.canSpend()) return fallbackResponse("budget");

  const started = Date.now();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let fallback: FallbackReason | undefined;
      const emit = (e: AskEvent) => {
        if (e.type === "fallback") fallback = e.reason;
        controller.enqueue(encoder.encode(encodeEvent(e)));
      };
      try {
        const result = await runAskAgent({ provider, messages, postSlugs: getAllSlugs(), emit });
        if (result) {
          if (result.costUsd !== null) budget.record(result.costUsd);
          log({ ms: Date.now() - started, provider: provider.id, model: provider.model, usage: result.usage, costUsd: result.costUsd });
        } else {
          log({ ms: Date.now() - started, provider: provider.id, model: provider.model, reason: fallback });
        }
      } catch (e) {
        const reason: FallbackReason = e instanceof ProviderRateLimitError ? "rate_limited" : "error";
        emit({ type: "fallback", reason });
        // The provider's error status, type and message (about the request, never the question text).
        const err = e as { status?: number; name?: string; message?: string; error?: { error?: { type?: string; message?: string } } };
        log({
          ms: Date.now() - started,
          provider: provider.id,
          model: provider.model,
          reason,
          status: err.status,
          errorType: err.error?.error?.type ?? err.name,
          errorMessage: (err.error?.error?.message ?? err.message ?? "").slice(0, 200),
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: NDJSON_HEADERS });
}

// The Ask agent's tool loop. It knows only the AskProvider contract.

import { parsePageAction, type PageAction } from "@/lib/ask/actions";
import { ASK_LIMITS } from "@/lib/ask/config";
import { estimateCostUsd } from "@/lib/ask/limits";
import { buildContextMessage, buildToolSpecs, SYSTEM_PROMPT } from "@/lib/ask/prompt";
import type { AskEvent } from "@/lib/ask/protocol";
import type { AskProvider, ChatMessage, Usage } from "@/lib/ask/providers/types";

const SECTION_LABELS: Record<string, string> = {
  home: "the top",
  systems: "Systems",
  experience: "Experience",
  projects: "Selected work",
  clients: "Client builds",
  blog: "the Blog",
  arcade: "the Arcade",
  contact: "Contact",
};

/** Server-side chip label; the browser may replace it with runPageAction's. */
function actionLabel(a: PageAction): string {
  switch (a.name) {
    case "fly_to":
      return `Flew to ${SECTION_LABELS[a.section]}`;
    case "open_system":
      return `Opened the ${a.pipeline} pipeline`;
    case "open_post":
      return "Opened post";
    case "open_arcade":
      return "Opened the arcade";
  }
}

export async function runAskAgent(o: {
  provider: AskProvider;
  messages: ChatMessage[];
  postSlugs: string[];
  emit: (e: AskEvent) => void;
  maxTurns?: number;
  now?: () => number;
}): Promise<{ usage: Usage; costUsd: number | null } | null> {
  const { provider, emit, maxTurns = ASK_LIMITS.maxTurns, now = Date.now } = o;
  const started = now();

  // Context goes on the latest question only; earlier turns go as plain text. The previous
  // user question also feeds retrieval so a follow-up keeps its topic.
  const roles = o.messages.map((m) => m.role);
  const lastUser = roles.lastIndexOf("user");
  const question = o.messages[lastUser]?.content ?? "";
  const prevUser = roles.lastIndexOf("user", lastUser - 1);
  const ctx = buildContextMessage(question, prevUser >= 0 ? o.messages[prevUser].content : undefined);
  const messages = o.messages.map((m, i) => (i === lastUser ? { ...m, content: `${ctx.text}\n\n${m.content}` } : m));

  emit({ type: "sources", sources: ctx.sources.map((c) => ({ id: c.id, source: c.source, ...(c.href ? { href: c.href } : {}) })) });

  const session = provider.start({ system: SYSTEM_PROMPT, tools: buildToolSpecs(o.postSlugs), messages });
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

  for (let turn = 0; turn < maxTurns; turn++) {
    const r = await session.turn((text) => emit({ type: "text", text }));
    usage.input += r.usage.input;
    usage.output += r.usage.output;
    usage.cacheRead += r.usage.cacheRead;
    usage.cacheWrite += r.usage.cacheWrite;

    if (r.stop === "refusal" || r.stop === "error") {
      emit({ type: "fallback", reason: r.stop });
      return null;
    }
    if (r.stop !== "tool_use") break;

    const results = r.toolCalls.map((call) => {
      const action = parsePageAction(call.name, call.input);
      if (!action) return { id: call.id, content: "invalid input", isError: true };
      emit({ type: "action", action, label: actionLabel(action) });
      return { id: call.id, content: "done", isError: false };
    });
    session.addToolResults(results);
  }

  const costUsd = estimateCostUsd(usage, provider.price);
  emit({ type: "done", ms: now() - started, provider: provider.id, model: provider.model, usage, costUsd });
  return { usage, costUsd };
}

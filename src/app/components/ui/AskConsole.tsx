"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, CornerDownLeft, RotateCcw } from "lucide-react";
import { getIndex, MIN_SCORE } from "@/lib/retrieval";
import { runPageAction } from "@/lib/ask/actions";
import { emitAskState } from "@/lib/ask/events";
import { readAskEvents, StreamDroppedError } from "@/lib/ask/protocol";
import type { ChatMessage } from "@/lib/ask/providers/types";
import { OPEN_ARCADE_EVENT } from "../sections/ArcadeSection";

const PLAY_COMMAND = /^\/?(play|game|games|arcade)$/i;
const MAX_CHARS = 500;
// Earlier messages sent back as memory: an even number, so the request starts with a user message.
const HISTORY_SENT = 6;
const CITE = /\[c:([a-z0-9-]+)\]/gi;
// A citation marker still arriving at the end of the streamed text.
const PARTIAL_CITE = /\[(c(:[a-z0-9-]*)?)?$/i;

const OFFLINE_NOTE = "Offline mode: answering from the site index.";
const DROPPED_NOTE = "Connection dropped.";

const SUGGESTIONS = [
  "How do you use AI in your SDLC?",
  "How does your hybrid RAG work?",
  "How do you cut LLM costs?",
  "Have you built AI agents?",
  "What have you built for clients?",
];

type Phase = "idle" | "retrieving" | "answering" | "done";
type Source = { id: string; source: string; href?: string; score?: number };

/** A question handed in from outside the console (the dock's pill). A new `id` runs it again. */
export interface AskRequest {
  query: string;
  id: number;
}

interface AskConsoleProps {
  /** Shorter transcript for the dock. */
  compact?: boolean;
  /** Play the first suggestion when the console scrolls into view. */
  autoplay?: boolean;
  request?: AskRequest | null;
}

function formatCost(costUsd: number | null): string | null {
  if (costUsd === null) return null;
  if (costUsd === 0) return "free";
  return `$${costUsd.toFixed(4)}`;
}

/** Answer text with [c:id] markers rendered as numbered superscript links to their sources. */
function Cited({ text, sources }: { text: string; sources: Source[] }) {
  const shown = text.replace(PARTIAL_CITE, "");
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of shown.matchAll(CITE)) {
    const at = m.index ?? 0;
    parts.push(shown.slice(last, at));
    last = at + m[0].length;
    const n = sources.findIndex((s) => s.id === m[1]);
    // Never show a citation to a chunk the answer wasn't grounded on.
    if (n < 0) continue;
    const src = sources[n];
    parts.push(
      src.href ? (
        <Link key={at} href={src.href} title={src.source} className="ml-0.5 align-super font-mono text-[10px] text-[color:var(--signal)] hover:underline">
          [{n + 1}]
        </Link>
      ) : (
        <sup key={at} title={src.source} className="ml-0.5 font-mono text-[10px] text-[color:var(--signal)]">
          [{n + 1}]
        </sup>
      )
    );
  }
  parts.push(shown.slice(last));
  return <>{parts}</>;
}

export function AskConsole({ compact = false, autoplay = true, request = null }: AskConsoleProps) {
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<"agent" | "local">("agent");
  const [sources, setSources] = useState<Source[]>([]);
  const [chips, setChips] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [meta, setMeta] = useState("");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const historyRef = useRef<ChatMessage[]>([]);
  const runId = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Keep the newest streamed tokens in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [answer, phase, chips, note]);

  /** The in-browser BM25 answer, typed out. The fallback whenever the agent is unavailable. */
  const answerLocally = useCallback((q: string, id: number, fallbackNote: string | null) => {
    setMode("local");
    setPhase("retrieving");
    setAnswer("");
    setChips([]);
    const t0 = performance.now();
    const results = getIndex().search(q, 3);
    const ms = performance.now() - t0;
    const grounded = results.filter((h) => h.score >= MIN_SCORE);
    const full = grounded.length
      ? grounded.map((h) => `${h.chunk.text} [c:${h.chunk.id}]`).join("\n\n")
      : "Nothing in the index scores above threshold for that. A grounded system should say so instead of guessing. Try asking about RAG, agents, latency, costs or payments.";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const finish = () => {
      setPhase("done");
      setNote(fallbackNote);
      setMeta(`${ms.toFixed(2)} ms · bm25`);
      emitAskState("idle");
    };

    // Short pause so the retrieval step is visible before the answer types out.
    setTimeout(
      () => {
        if (id !== runId.current) return;
        setSources(grounded.map((h) => ({ id: h.chunk.id, source: h.chunk.source, href: h.chunk.href, score: h.score })));
        setPhase("answering");
        emitAskState("answering");
        if (reduced) {
          setAnswer(full);
          finish();
          return;
        }
        let pos = 0;
        timer.current = setInterval(() => {
          if (id !== runId.current) return;
          pos = Math.min(full.length, pos + 4);
          setAnswer(full.slice(0, pos));
          if (pos >= full.length) {
            if (timer.current) clearInterval(timer.current);
            finish();
          }
        }, 14);
      },
      reduced ? 0 : 420
    );
  }, []);

  const run = useCallback(
    async (q: string) => {
      const trimmed = q.trim().slice(0, MAX_CHARS);
      if (!trimmed) return;
      const id = ++runId.current;
      if (timer.current) clearInterval(timer.current);
      abortRef.current?.abort();

      setAsked(trimmed);
      setQuery("");
      setAnswer("");
      setSources([]);
      setChips([]);
      setNote(null);
      setMeta("");

      // Easter egg: `play` skips retrieval and opens the arcade.
      if (PLAY_COMMAND.test(trimmed)) {
        setMode("local");
        setPhase("done");
        setAnswer("Opening the arcade. Three tiny games about the problems I solve at work.");
        window.dispatchEvent(new CustomEvent(OPEN_ARCADE_EVENT, { detail: "pipeline" }));
        setTimeout(() => document.getElementById("arcade")?.scrollIntoView({ behavior: "smooth" }), 500);
        return;
      }

      setMode("agent");
      setPhase("retrieving");
      emitAskState("thinking");
      const controller = new AbortController();
      abortRef.current = controller;
      const messages: ChatMessage[] = [...historyRef.current.slice(-HISTORY_SENT), { role: "user", content: trimmed }];

      let text = "";
      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`ask failed: ${res.status}`);

        for await (const e of readAskEvents(res.body)) {
          if (id !== runId.current) return;
          switch (e.type) {
            case "sources":
              setSources(e.sources);
              break;
            case "action":
              setChips((c) => [...c, runPageAction(e.action)]);
              break;
            case "text":
              if (!text) {
                setPhase("answering");
                emitAskState("answering");
              }
              text += e.text;
              setAnswer(text);
              break;
            case "done":
              setMeta([`${e.ms} ms`, e.model, formatCost(e.costUsd)].filter(Boolean).join(" · "));
              setPhase("done");
              emitAskState("idle");
              setHistory((h) => [...h, { role: "user", content: trimmed }, { role: "assistant", content: text }]);
              return;
            case "fallback":
              answerLocally(trimmed, id, OFFLINE_NOTE);
              return;
          }
        }
      } catch (err) {
        if (controller.signal.aborted || id !== runId.current) return;
        if (err instanceof StreamDroppedError && text) {
          // Keep what arrived and say the rest is missing.
          setPhase("done");
          setNote(DROPPED_NOTE);
          emitAskState("idle");
          return;
        }
        answerLocally(trimmed, id, OFFLINE_NOTE);
      }
    },
    [answerLocally]
  );

  const newChat = () => {
    runId.current++;
    abortRef.current?.abort();
    if (timer.current) clearInterval(timer.current);
    setHistory([]);
    setAsked("");
    setAnswer("");
    setSources([]);
    setChips([]);
    setNote(null);
    setMeta("");
    setPhase("idle");
    emitAskState("idle");
  };

  // Play the first suggestion once the console scrolls into view.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!autoplay) return;
    const el = rootRef.current;
    let t: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        t = setTimeout(() => run(SUGGESTIONS[0]), 400);
      },
      { threshold: 0.4 }
    );
    if (el) io.observe(el);
    return () => {
      io.disconnect();
      if (t) clearTimeout(t);
    };
  }, [run, autoplay]);

  // Stop timers and the in-flight request when the console unmounts.
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      abortRef.current?.abort();
    },
    []
  );

  // Run questions handed in from the dock.
  useEffect(() => {
    if (request) run(request.query);
  }, [request, run]);

  const top = sources[0]?.score ?? 1;
  const busy = phase === "retrieving" || phase === "answering";
  // Questions before the one on screen (the one on screen joins history once answered).
  const shownIsInHistory = history.length > 0 && history[history.length - 2]?.content === asked;
  const earlier = history.length / 2 - (shownIsInHistory ? 1 : 0);

  return (
    <div ref={rootRef} className="relative rounded-2xl border border-white/10 bg-[color:var(--ink)]/90 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl overflow-hidden">
      {/* Header */}
      <div className={`flex items-center justify-between gap-3 border-b border-white/[0.07] py-3 pl-4 ${compact ? "pr-12" : "pr-4"}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className={`absolute inline-flex h-full w-full rounded-full bg-[color:var(--signal)] opacity-60 ${busy ? "animate-ping" : ""}`} />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[color:var(--signal)]" />
          </span>
          <span className="font-mono text-xs text-white/70 truncate">ask-my-portfolio</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-[10px] text-white/40">{mode === "agent" ? "bm25 → llm · streaming" : "bm25 · in-browser · no llm"}</span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={newChat}
              className="inline-flex items-center gap-1 font-mono text-[10px] text-white/50 transition-colors hover:text-white cursor-pointer"
            >
              <RotateCcw size={10} /> New chat
            </button>
          )}
        </div>
      </div>

      {/* Transcript */}
      <div
        ref={scrollRef}
        className={`px-4 pt-4 pb-3 ${compact ? "h-[min(38dvh,300px)]" : "h-[300px] sm:h-[320px]"} overflow-y-auto [scrollbar-width:thin] font-mono text-[12.5px] leading-relaxed`}
        aria-live="polite"
      >
        {earlier > 0 && (
          <div className="mb-2 text-[10px] uppercase tracking-wider text-white/30">
            {earlier} earlier {earlier === 1 ? "question" : "questions"} in this chat
          </div>
        )}

        {asked && (
          <div className="flex gap-2 text-white">
            <span className="text-[color:var(--signal)] select-none">›</span>
            <span>{asked}</span>
          </div>
        )}

        {phase !== "idle" && (phase === "retrieving" || sources.length > 0 || mode === "local") && (
          <div className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-white/40">
              <span>{mode === "agent" ? "retrieve · grounding" : "retrieve · top-k=3"}</span>
              <span>{phase === "retrieving" ? "searching…" : `${sources.length} ${sources.length === 1 ? "chunk" : "chunks"}`}</span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {phase === "retrieving" && sources.length === 0 && [0, 1, 2].map((i) => <li key={i} className="h-4 rounded bg-white/[0.04] animate-pulse" />)}
              {phase !== "retrieving" && sources.length === 0 && <li className="text-white/40 text-[11px]">no chunk above threshold ({MIN_SCORE})</li>}
              {sources.map((s, i) => (
                <li key={s.id} className="flex items-center gap-2 text-[11px]">
                  <span className="text-white/40 w-4">[{i + 1}]</span>
                  {s.href ? (
                    <Link href={s.href} className="text-[color:var(--signal)] hover:underline truncate flex-1">
                      {s.source}
                    </Link>
                  ) : (
                    <span className="text-white/70 truncate flex-1">{s.source}</span>
                  )}
                  {s.score !== undefined && (
                    <>
                      <span className="hidden sm:block h-1 w-14 rounded-full bg-white/[0.06] overflow-hidden">
                        <span className="block h-full bg-[color:var(--signal)]" style={{ width: `${Math.max(12, (s.score / top) * 100)}%` }} />
                      </span>
                      <span className="text-white/50 w-9 text-right tabular-nums">{s.score.toFixed(1)}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {chips.map((c, i) => (
              <span key={i} className="rounded-full border border-[color:var(--signal)]/30 bg-[color:var(--signal)]/[0.06] px-2 py-0.5 text-[10.5px] text-[color:var(--signal)]">
                ↳ {c}
              </span>
            ))}
          </div>
        )}

        {answer && (
          <p className="mt-3 whitespace-pre-line font-sans text-[13.5px] leading-relaxed text-white/80">
            <Cited text={answer} sources={sources} />
            {phase === "answering" && <span className="caret ml-0.5 inline-block h-[1em] w-[7px] translate-y-[2px] bg-[color:var(--signal)]" />}
          </p>
        )}

        {note && <p className="mt-2 text-[11px] text-white/40">{note}</p>}
        {meta && phase === "done" && <p className="mt-2 text-[10px] text-white/30 tabular-nums">{meta}</p>}
      </div>

      {/* Suggestions */}
      <div className="flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => run(s)}
            className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/60 transition-colors hover:border-[color:var(--signal)]/50 hover:text-white cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(query);
        }}
        className="flex items-center gap-2 border-t border-white/[0.07] px-3 py-2.5"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about Samuel&apos;s work
        </label>
        <input
          id="ask-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={MAX_CHARS}
          placeholder="Ask about RAG, agents, costs… or type play"
          autoComplete="off"
          className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
        />
        <span className="hidden sm:flex items-center gap-1 font-mono text-[10px] text-white/30">
          <CornerDownLeft size={11} /> enter
        </span>
        <button
          type="submit"
          aria-label="Ask"
          disabled={!query.trim()}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[color:var(--signal)] text-[color:var(--accent-foreground)] transition-opacity disabled:opacity-30 cursor-pointer disabled:cursor-default"
        >
          <ArrowUp size={15} />
        </button>
      </form>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp, X } from "lucide-react";
import { AskConsole, type AskRequest } from "./AskConsole";
import { OPEN_ASK_EVENT } from "@/lib/ask/events";

const STEPS = [
  { n: "01", t: "Tokenise", d: "Your question is lowercased, split and stripped of stopwords, then expanded with a few synonyms." },
  { n: "02", t: "Rank", d: "BM25 scores every chunk of this site, in your browser, in under a millisecond." },
  { n: "03", t: "Ground", d: "Only chunks above a score threshold are used. No match, no made-up answer." },
];

// Space the collapsed pill takes at the bottom of the screen, reserved as page padding.
const DOCK_GAP_PX = 16;

export function AskDock() {
  const pathname = usePathname();
  const hidden = pathname?.startsWith("/blog") ?? false;

  const [expanded, setExpanded] = useState(false);
  // Once opened, the console stays mounted while collapsed so the chat history survives.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (expanded) setOpened(true);
  }, [expanded]);
  const [draft, setDraft] = useState("");
  const [request, setRequest] = useState<AskRequest | null>(null);
  const pillRef = useRef<HTMLFormElement>(null);
  const nextId = useRef(0);

  const ask = useCallback((q?: string) => {
    setExpanded(true);
    const query = q?.trim();
    if (query) setRequest({ query, id: ++nextId.current });
  }, []);

  // Other parts of the page open the dock through this event.
  useEffect(() => {
    const onOpen = (e: Event) => ask((e as CustomEvent<string | undefined>).detail);
    window.addEventListener(OPEN_ASK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ASK_EVENT, onOpen);
  }, [ask]);

  // Esc collapses the expanded dock.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // Reserve the collapsed pill's height as bottom padding so it never covers content.
  useEffect(() => {
    const root = document.documentElement;
    if (hidden) {
      root.style.setProperty("--dock-h", "0px");
      return;
    }
    const el = pillRef.current;
    if (!el) return;
    const set = () => root.style.setProperty("--dock-h", `${el.offsetHeight + DOCK_GAP_PX * 2}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hidden, expanded]);

  if (hidden) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4" style={{ paddingBottom: DOCK_GAP_PX }}>
      {(expanded || opened) && (
        <div
          role="dialog"
          aria-label="Ask my portfolio"
          hidden={!expanded}
          className="pointer-events-auto w-full max-w-2xl max-h-[min(80dvh,640px)] overflow-y-auto rounded-2xl [scrollbar-width:thin]"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Close the ask console"
              className="absolute right-3 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-md text-white/50 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
            <AskConsole compact autoplay={false} request={request} />
          </div>
          <details className="mt-2 rounded-xl border border-white/10 bg-[color:var(--ink)]/90 px-4 py-2.5 backdrop-blur-xl">
            <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.14em] text-white/50 hover:text-white">
              How this works
            </summary>
            <ol className="mt-3 space-y-3 pb-1">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-3">
                  <span className="font-mono text-[11px] text-[color:var(--signal)] pt-0.5">{s.n}</span>
                  <div>
                    <div className="text-sm font-medium text-white">{s.t}</div>
                    <div className="mt-0.5 text-sm text-white/50 leading-relaxed">{s.d}</div>
                  </div>
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}
      {!expanded && (
        <form
          ref={pillRef}
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
            setDraft("");
          }}
          className="pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-full border border-white/12 bg-[color:var(--ink)]/85 py-1.5 pl-4 pr-1.5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
        >
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[color:var(--signal)] opacity-50" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[color:var(--signal)]" />
          </span>
          <label htmlFor="ask-dock-input" className="sr-only">
            Ask about my work
          </label>
          <input
            id="ask-dock-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about my work…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-white placeholder:text-white/40 focus:outline-none"
          />
          <button
            type="submit"
            aria-label={draft.trim() ? "Ask" : "Open the ask console"}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[color:var(--signal)] px-3 text-xs font-medium text-[color:var(--accent-foreground)] cursor-pointer"
          >
            Ask
            <ArrowUp size={13} />
          </button>
        </form>
      )}
    </div>
  );
}

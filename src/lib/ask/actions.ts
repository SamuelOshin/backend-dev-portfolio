// Page actions the Ask guide may trigger. The server validates the model's tool
// calls with these schemas; the browser runs the validated actions.

import { z } from "zod";
import { pipelines } from "@/data/portfolio";
import { OPEN_ARCADE_EVENT } from "@/lib/ask/events";

export const SECTION_IDS = ["home", "systems", "experience", "projects", "clients", "blog", "arcade", "contact"] as const;
export const PIPELINE_IDS = ["rag", "ingest", "watchdog", "ledger"] as const;
export const GAME_IDS = ["pipeline", "retriever", "cache"] as const;

export type SectionId = (typeof SECTION_IDS)[number];
export type PipelineId = (typeof PIPELINE_IDS)[number];
export type GameId = (typeof GAME_IDS)[number];

export const OPEN_SYSTEM_EVENT = "systems:open";
export interface OpenSystemDetail {
  pipeline: PipelineId;
  stage?: string;
}

export const PageActionSchema = z.discriminatedUnion("name", [
  z.object({ name: z.literal("fly_to"), section: z.enum(SECTION_IDS) }),
  z.object({ name: z.literal("open_system"), pipeline: z.enum(PIPELINE_IDS), stage: z.string().regex(/^[a-z0-9-]+$/).optional() }),
  z.object({ name: z.literal("open_post"), slug: z.string().regex(/^[a-z0-9-]+$/) }),
  z.object({ name: z.literal("open_arcade"), game: z.enum(GAME_IDS) }),
]);

export type PageAction = z.infer<typeof PageActionSchema>;

/** Validate a tool call from the model. Anything outside the enums returns null and never runs. */
export function parsePageAction(name: string, input: unknown): PageAction | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const parsed = PageActionSchema.safeParse({ ...input, name });
  return parsed.success ? parsed.data : null;
}

const SECTION_LABELS: Record<SectionId, string> = {
  home: "the top",
  systems: "Systems",
  experience: "Experience",
  projects: "Selected work",
  clients: "Client builds",
  blog: "the Blog",
  arcade: "the Arcade",
  contact: "Contact",
};

function scrollToSection(id: SectionId) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

/** Run a validated action in the browser and return the chip label shown above the answer. */
export function runPageAction(a: PageAction): string {
  switch (a.name) {
    case "fly_to":
      scrollToSection(a.section);
      return `Flew to ${SECTION_LABELS[a.section]}`;
    case "open_system": {
      window.dispatchEvent(new CustomEvent<OpenSystemDetail>(OPEN_SYSTEM_EVENT, { detail: { pipeline: a.pipeline, stage: a.stage } }));
      scrollToSection("systems");
      const name = pipelines.find((p) => p.id === a.pipeline)?.name ?? a.pipeline;
      return `Opened the ${name} pipeline`;
    }
    case "open_post":
      window.location.assign(`/blog/${a.slug}`);
      return "Opened post";
    case "open_arcade":
      window.dispatchEvent(new CustomEvent(OPEN_ARCADE_EVENT, { detail: a.game }));
      scrollToSection("arcade");
      return "Opened the arcade";
  }
}

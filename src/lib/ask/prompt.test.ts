import { describe, expect, it } from "vitest";
import { projects } from "@/data/portfolio";
import { buildContextMessage } from "@/lib/ask/prompt";
import { getIndex } from "@/lib/retrieval";

const ids = (q: string, prev?: string) => buildContextMessage(q, prev).sources.map((c) => c.id);

describe("buildContextMessage follow-ups", () => {
  it("grounds a follow-up in the earlier question's topic", () => {
    const got = ids("Which one is open source?", "Have you built AI agents?");
    expect(got).toContain("cap-agents");
    expect(got).toContain("proj-2");
    expect(got.length).toBeLessThanOrEqual(6);
  });

  it("keeps the latest question's top three hits when the topic changes", () => {
    const alone = ids("How does your hybrid RAG work?");
    const withPrev = ids("How does your hybrid RAG work?", "Have you built AI agents?");
    expect(withPrev[0]).toBe(alone[0]);
    for (const id of alone.slice(0, 3)) expect(withPrev).toContain(id);
  });

  it("is unchanged when there is no earlier question", () => {
    expect(ids("Have you built AI agents?", undefined)).toEqual(ids("Have you built AI agents?"));
  });
});

describe("project chunks", () => {
  it("say a project with a GitHub link is open source, and link it", () => {
    const i = projects.findIndex((p) => p.githubUrl);
    const chunk = getIndex().chunks.find((c) => c.id === `proj-${i}`)!;
    expect(chunk.text).toContain("Open source");
    expect(chunk.text).toContain(projects[i].githubUrl);
    expect(chunk.href).toBe(projects[i].githubUrl);
  });
});

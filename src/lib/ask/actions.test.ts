import { describe, expect, it } from "vitest";
import { parsePageAction } from "@/lib/ask/actions";

describe("parsePageAction", () => {
  it("accepts a valid fly_to", () => {
    expect(parsePageAction("fly_to", { section: "experience" })).toEqual({ name: "fly_to", section: "experience" });
  });
  it("accepts open_system with an optional stage", () => {
    expect(parsePageAction("open_system", { pipeline: "rag", stage: "retrieve" })).toEqual({ name: "open_system", pipeline: "rag", stage: "retrieve" });
  });
  it("rejects sections, pipelines and games outside the enums", () => {
    expect(parsePageAction("fly_to", { section: "admin" })).toBeNull();
    expect(parsePageAction("open_system", { pipeline: "payments" })).toBeNull();
    expect(parsePageAction("open_arcade", { game: "doom" })).toBeNull();
  });
  it("rejects slugs that could escape /blog", () => {
    expect(parsePageAction("open_post", { slug: "../admin" })).toBeNull();
    expect(parsePageAction("open_post", { slug: "https://evil.example" })).toBeNull();
  });
  it("rejects unknown tool names", () => {
    expect(parsePageAction("delete_site", {})).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { prdToMarkdown, slugify } from "../src/render/markdown";
import type { Prd } from "../src/types";

const prd: Prd = {
  title: "SafeSync",
  oneLiner: "Note sync that never loses an edit",
  problemStatement: "Users lose data to sync conflicts.",
  targetUser: "Note-taking power users",
  evidence: [
    {
      quote: "Sync conflicts eat my notes' edits constantly.",
      url: "https://news.ycombinator.com/item?id=40000002",
      source: "hackernews",
    },
  ],
  opportunity: {
    frequency: 12,
    severity: 4.2,
    hot: 4,
    useful: 5,
    complexity: 3,
    potential: 5,
  },
  proposedSolution: "CRDT-based sync engine.",
  features: [
    {
      name: "Conflict-free merge",
      description: "CRDT merges",
      priority: "must",
    },
    {
      name: "Version history",
      description: "Browse old versions",
      priority: "should",
    },
    {
      name: "Offline mode",
      description: "Full offline support",
      priority: "could",
    },
  ],
  successMetrics: ["Zero reported data loss"],
  risks: ["CRDT complexity"],
  openQuestions: ["Local-first only?"],
};

describe("prdToMarkdown", () => {
  it("renders every section with evidence links and scorecard", () => {
    const markdown = prdToMarkdown(prd, {
      topic: "note taking apps",
      model: "anthropic/claude-sonnet-5",
      generatedAt: "2026-07-04",
      docCount: 200,
      painPointCount: 48,
    });

    expect(markdown).toContain("# SafeSync");
    expect(markdown).toContain("> Note sync that never loses an edit");
    expect(markdown).toContain("## Opportunity scorecard");
    expect(markdown).toContain("| Potential | 5/5 |");
    expect(markdown).toContain(
      "[hackernews](https://news.ycombinator.com/item?id=40000002)",
    );
    expect(markdown).toContain("### Must have");
    expect(markdown).toContain("**Conflict-free merge**");
    expect(markdown).toMatchSnapshot();
  });
});

describe("slugify", () => {
  it("builds a filesystem-safe slug", () => {
    expect(slugify("SafeSync: Notes & Sync!")).toBe("safesync-notes-sync");
  });
});

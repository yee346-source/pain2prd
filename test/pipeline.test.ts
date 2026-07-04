import { describe, expect, it } from "vitest";
import { clusterPainPoints } from "../src/pipeline/cluster";
import { extractPainPoints } from "../src/pipeline/extract";
import { synthesizePrd } from "../src/pipeline/synthesize";
import type { Cluster, PainPoint, RawDoc } from "../src/types";
import { mockStructuredModel } from "./helpers";

function doc(id: string, body: string): RawDoc {
  return {
    id,
    source: "hackernews",
    url: `https://news.ycombinator.com/item?id=${id.split(":")[1]}`,
    body,
    author: "someone",
    createdAt: "2026-06-01T12:00:00Z",
  };
}

function painPoint(id: string, summary: string, severity: number): PainPoint {
  return {
    id,
    summary,
    quote: `quote for ${summary}`,
    severity,
    docId: "hackernews:1",
    url: "https://news.ycombinator.com/item?id=1",
    source: "hackernews",
    tags: [],
  };
}

describe("extractPainPoints", () => {
  it("maps extracted pain points, assigns ids, and drops unknown doc refs", async () => {
    const docs = [
      doc("hackernews:1", "sync is broken"),
      doc("hackernews:2", "search is bad"),
    ];
    const { model } = mockStructuredModel([
      {
        painPoints: [
          {
            docId: "hackernews:1",
            summary: "Sync loses data",
            quote: "sync is broken",
            severity: 4,
            tags: ["sync"],
          },
          {
            docId: "hackernews:999",
            summary: "Hallucinated",
            quote: "not real",
            severity: 3,
            tags: [],
          },
        ],
      },
    ]);

    const painPoints = await extractPainPoints(docs, {
      model,
      topic: "note apps",
    });

    expect(painPoints).toHaveLength(1);
    expect(painPoints[0]?.id).toBe("pp-1");
    expect(painPoints[0]?.summary).toBe("Sync loses data");
    expect(painPoints[0]?.url).toBe("https://news.ycombinator.com/item?id=1");
    expect(painPoints[0]?.source).toBe("hackernews");
  });

  it("processes docs in batches and keeps numbering across batches", async () => {
    const docs = [
      doc("hackernews:1", "a"),
      doc("hackernews:2", "b"),
      doc("hackernews:3", "c"),
    ];
    const { model, calls } = mockStructuredModel([
      {
        painPoints: [
          {
            docId: "hackernews:1",
            summary: "one",
            quote: "a",
            severity: 2,
            tags: [],
          },
        ],
      },
      {
        painPoints: [
          {
            docId: "hackernews:3",
            summary: "two",
            quote: "c",
            severity: 5,
            tags: [],
          },
        ],
      },
    ]);

    const painPoints = await extractPainPoints(docs, {
      model,
      topic: "x",
      batchSize: 2,
    });

    expect(calls).toHaveLength(2);
    expect(painPoints.map((p) => p.id)).toEqual(["pp-1", "pp-2"]);
  });
});

describe("clusterPainPoints", () => {
  it("assigns cluster ids, drops unknown pain point refs, sorts by size", async () => {
    const painPoints = [
      painPoint("pp-1", "sync loses data", 4),
      painPoint("pp-2", "sync conflicts", 5),
      painPoint("pp-3", "search misses notes", 3),
    ];
    const { model } = mockStructuredModel([
      {
        clusters: [
          {
            title: "Bad search",
            description: "Search does not find notes",
            painPointIds: ["pp-3"],
          },
          {
            title: "Sync data loss",
            description: "Sync destroys user data",
            painPointIds: ["pp-1", "pp-2", "pp-404"],
          },
        ],
      },
    ]);

    const clusters = await clusterPainPoints(painPoints, {
      model,
      topic: "note apps",
    });

    expect(clusters).toHaveLength(2);
    expect(clusters[0]?.id).toBe("cl-1");
    expect(clusters[0]?.title).toBe("Sync data loss");
    expect(clusters[0]?.painPointIds).toEqual(["pp-1", "pp-2"]);
    expect(clusters[1]?.title).toBe("Bad search");
  });
});

describe("synthesizePrd", () => {
  it("computes frequency and severity, takes LLM sections and scores", async () => {
    const cluster: Cluster = {
      id: "cl-1",
      title: "Sync data loss",
      description: "Sync destroys user data",
      painPointIds: ["pp-1", "pp-2"],
    };
    const painPoints = [
      painPoint("pp-1", "sync loses data", 4),
      painPoint("pp-2", "conflicts", 5),
    ];
    const { model } = mockStructuredModel([
      {
        title: "SafeSync",
        oneLiner: "Note sync that never loses an edit",
        problemStatement: "Users lose data to sync conflicts.",
        targetUser: "Note-taking power users",
        proposedSolution: "CRDT-based sync engine.",
        features: [
          {
            name: "Conflict-free merge",
            description: "CRDT merges",
            priority: "must",
          },
        ],
        successMetrics: ["Zero reported data loss"],
        risks: ["CRDT complexity"],
        openQuestions: ["Local-first only?"],
        scores: { hot: 4, useful: 5, complexity: 3, potential: 5 },
      },
    ]);

    const prd = await synthesizePrd(cluster, painPoints, {
      model,
      topic: "note apps",
    });

    expect(prd.title).toBe("SafeSync");
    expect(prd.opportunity.frequency).toBe(2);
    expect(prd.opportunity.severity).toBe(4.5);
    expect(prd.opportunity.potential).toBe(5);
    expect(prd.evidence).toHaveLength(2);
    expect(prd.evidence[0]?.quote).toBe("quote for conflicts");
    expect(prd.features[0]?.priority).toBe("must");
  });
});

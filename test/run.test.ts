import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";
import { runAnalyze, runCollect, runPrd } from "../src/pipeline/run";
import { fetchRouter, jsonResponse, mockStructuredModel } from "./helpers";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pain2prd-run-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const hnPage = {
  hits: [
    {
      objectID: "1",
      author: "a",
      created_at: "2026-06-01T12:00:00Z",
      comment_text: "sync is broken",
      story_id: 2,
    },
  ],
  nbPages: 1,
  page: 0,
};

const config = parseConfig(`
topic: note taking
sources:
  hackernews:
    queries: ["note"]
`);

describe("pipeline orchestration", () => {
  it("collect writes raw.jsonl, analyze writes artifacts, prd writes markdown", async () => {
    const cacheDir = tempDir();
    const outputDir = tempDir();
    const { fetchImpl } = fetchRouter([
      ["hn.algolia.com", () => jsonResponse(hnPage)],
    ]);

    const collected = await runCollect(config, cacheDir, {
      fetchImpl,
      politeDelayMs: 0,
      env: {},
    });
    expect(collected.docs).toHaveLength(1);
    expect(existsSync(join(cacheDir, "raw.jsonl"))).toBe(true);

    const { model } = mockStructuredModel([
      {
        painPoints: [
          {
            docId: "hackernews:1",
            summary: "Sync loses data",
            quote: "sync is broken",
            severity: 4,
            tags: [],
          },
        ],
      },
      {
        clusters: [
          {
            title: "Sync data loss",
            description: "Sync destroys data",
            painPointIds: ["pp-1"],
          },
        ],
      },
      {
        title: "SafeSync",
        oneLiner: "Sync that works",
        problemStatement: "p",
        targetUser: "t",
        proposedSolution: "s",
        features: [{ name: "f", description: "d", priority: "must" }],
        successMetrics: ["m"],
        risks: ["r"],
        openQuestions: ["q"],
        scores: { hot: 4, useful: 5, complexity: 3, potential: 5 },
      },
    ]);

    const analyzed = await runAnalyze(config, model, cacheDir);
    expect(analyzed.painPoints).toHaveLength(1);
    expect(analyzed.clusters).toHaveLength(1);
    expect(existsSync(join(cacheDir, "painpoints.json"))).toBe(true);
    expect(existsSync(join(cacheDir, "clusters.json"))).toBe(true);

    const prd = await runPrd(config, model, cacheDir, { outputDir });
    expect(prd.path).toContain("safesync");
    const markdown = readFileSync(prd.path, "utf8");
    expect(markdown).toContain("# SafeSync");
    expect(markdown).toContain("note taking");
  });

  it("prd points at the earliest missing stage", async () => {
    const cacheDir = tempDir();
    const { model } = mockStructuredModel([{}]);
    await expect(
      runPrd(config, model, cacheDir, { outputDir: tempDir() }),
    ).rejects.toThrow(/pain2prd collect/);

    const { writeRawDocs } = await import("../src/cache");
    await writeRawDocs(cacheDir, []);
    await expect(
      runPrd(config, model, cacheDir, { outputDir: tempDir() }),
    ).rejects.toThrow(/pain2prd analyze/);
  });
});

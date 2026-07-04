import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CacheError,
  readPainPoints,
  readRawDocs,
  writePainPoints,
  writeRawDocs,
} from "../src/cache";
import type { PainPoint, RawDoc } from "../src/types";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "pain2prd-test-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const doc: RawDoc = {
  id: "hackernews:1",
  source: "hackernews",
  url: "https://news.ycombinator.com/item?id=1",
  body: "pain",
  author: "a",
  createdAt: "2026-06-01T12:00:00Z",
};

const painPoint: PainPoint = {
  id: "pp-1",
  summary: "s",
  quote: "q",
  severity: 3,
  docId: "hackernews:1",
  url: "https://news.ycombinator.com/item?id=1",
  source: "hackernews",
  tags: [],
};

describe("cache", () => {
  it("round-trips raw docs through jsonl", async () => {
    const dir = tempDir();
    await writeRawDocs(dir, [doc]);
    expect(await readRawDocs(dir)).toEqual([doc]);
  });

  it("round-trips pain points through json", async () => {
    const dir = tempDir();
    await writePainPoints(dir, [painPoint]);
    expect(await readPainPoints(dir)).toEqual([painPoint]);
  });

  it("tells the user which command to run when an artifact is missing", async () => {
    const dir = tempDir();
    await expect(readRawDocs(dir)).rejects.toThrow(/pain2prd collect/);
    await expect(readPainPoints(dir)).rejects.toThrow(/pain2prd analyze/);
  });

  it("rejects corrupted artifacts with a CacheError", async () => {
    const dir = tempDir();
    const { writeFile } = await import("node:fs/promises");
    await writeFile(join(dir, "painpoints.json"), `{"not": "valid"}`);
    await expect(readPainPoints(dir)).rejects.toThrow(CacheError);
  });
});

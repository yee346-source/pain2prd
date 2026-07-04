import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LanguageModel } from "ai";
import {
  readClusters,
  readPainPoints,
  readRawDocs,
  writeClusters,
  writePainPoints,
  writeRawDocs,
} from "../cache";
import type { Pain2PrdConfig } from "../config";
import { prdToMarkdown, slugify } from "../render/markdown";
import { type CollectResult, collectAll } from "../sources/index";
import type { CollectContext } from "../sources/types";
import type { Cluster, PainPoint } from "../types";
import { clusterPainPoints } from "./cluster";
import { extractPainPoints } from "./extract";
import { synthesizePrd } from "./synthesize";

/** Stage 1: scrape all configured sources and cache the raw docs. */
export async function runCollect(
  config: Pain2PrdConfig,
  cacheDir: string,
  context?: Partial<CollectContext>,
): Promise<CollectResult> {
  const result = await collectAll(config, context);
  await writeRawDocs(cacheDir, result.docs);
  return result;
}

export interface AnalyzeResult {
  painPoints: PainPoint[];
  clusters: Cluster[];
}

export interface AnalyzeOptions {
  onBatch?: ((done: number, total: number) => void) | undefined;
}

/** Stage 2 and 3: extract pain points from cached docs, then cluster them. */
export async function runAnalyze(
  config: Pain2PrdConfig,
  model: LanguageModel,
  cacheDir: string,
  options: AnalyzeOptions = {},
): Promise<AnalyzeResult> {
  const docs = await readRawDocs(cacheDir);
  const painPoints = await extractPainPoints(docs, {
    model,
    topic: config.topic,
    ...(options.onBatch ? { onBatch: options.onBatch } : {}),
  });
  await writePainPoints(cacheDir, painPoints);
  const clusters = await clusterPainPoints(painPoints, {
    model,
    topic: config.topic,
  });
  await writeClusters(cacheDir, clusters);
  return { painPoints, clusters };
}

export interface PrdResult {
  path: string;
  markdown: string;
  clusterId: string;
}

export interface PrdOptions {
  outputDir?: string | undefined;
  clusterId?: string | undefined;
}

/** Stage 4: synthesize a PRD for the chosen (default: largest) cluster and write it. */
export async function runPrd(
  config: Pain2PrdConfig,
  model: LanguageModel,
  cacheDir: string,
  options: PrdOptions = {},
): Promise<PrdResult> {
  const docs = await readRawDocs(cacheDir);
  const painPoints = await readPainPoints(cacheDir);
  const clusters = await readClusters(cacheDir);

  const cluster = options.clusterId
    ? clusters.find((candidate) => candidate.id === options.clusterId)
    : clusters[0];
  if (!cluster) {
    const available = clusters
      .map((candidate) => `${candidate.id} (${candidate.title})`)
      .join(", ");
    throw new Error(
      options.clusterId
        ? `cluster "${options.clusterId}" not found. Available: ${available || "none"}`
        : `no clusters found. Run "pain2prd analyze" on a config that yields pain points.`,
    );
  }

  const prd = await synthesizePrd(cluster, painPoints, {
    model,
    topic: config.topic,
  });
  const markdown = prdToMarkdown(prd, {
    topic: config.topic,
    model: config.llm.model,
    generatedAt: new Date().toISOString().slice(0, 10),
    docCount: docs.length,
    painPointCount: painPoints.length,
  });

  const outputDir = options.outputDir ?? config.output.dir;
  await mkdir(outputDir, { recursive: true });
  const path = join(outputDir, `${slugify(prd.title) || cluster.id}.md`);
  await writeFile(path, markdown, "utf8");
  return { path, markdown, clusterId: cluster.id };
}

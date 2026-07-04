import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  type Cluster,
  clusterSchema,
  type PainPoint,
  painPointSchema,
  type RawDoc,
  rawDocSchema,
} from "./types";

/** Default stage-artifact directory, relative to the working directory. */
export const CACHE_DIR = ".pain2prd";

export class CacheError extends Error {}

async function writeTextFile(
  cacheDir: string,
  name: string,
  text: string,
): Promise<void> {
  await mkdir(cacheDir, { recursive: true });
  await writeFile(join(cacheDir, name), text, "utf8");
}

async function readTextFile(
  cacheDir: string,
  name: string,
  hint: string,
): Promise<string> {
  try {
    return await readFile(join(cacheDir, name), "utf8");
  } catch {
    throw new CacheError(
      `${name} not found in ${cacheDir}. Run "${hint}" first.`,
    );
  }
}

function parseWith<T>(schema: z.ZodType<T>, data: unknown, name: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new CacheError(
      `${name} is corrupted (${result.error.issues[0]?.message ?? "invalid shape"}). ` +
        `Delete the ${CACHE_DIR} directory and rerun the pipeline.`,
    );
  }
  return result.data;
}

/** Raw docs are stored as JSONL: one document per line, easy to inspect and stream. */
export async function writeRawDocs(
  cacheDir: string,
  docs: RawDoc[],
): Promise<void> {
  const lines = docs.map((doc) => JSON.stringify(doc)).join("\n");
  await writeTextFile(cacheDir, "raw.jsonl", lines ? `${lines}\n` : "");
}

export async function readRawDocs(cacheDir: string): Promise<RawDoc[]> {
  const text = await readTextFile(cacheDir, "raw.jsonl", "pain2prd collect");
  const docs: RawDoc[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      continue;
    }
    let data: unknown;
    try {
      data = JSON.parse(line);
    } catch {
      throw new CacheError(
        `raw.jsonl contains an invalid line. Rerun "pain2prd collect".`,
      );
    }
    docs.push(parseWith(rawDocSchema, data, "raw.jsonl"));
  }
  return docs;
}

async function writeJsonArtifact(
  cacheDir: string,
  name: string,
  value: unknown,
): Promise<void> {
  await writeTextFile(cacheDir, name, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJsonArtifact<T>(
  cacheDir: string,
  name: string,
  schema: z.ZodType<T>,
  hint: string,
): Promise<T> {
  const text = await readTextFile(cacheDir, name, hint);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CacheError(`${name} is not valid JSON. Rerun "${hint}".`);
  }
  return parseWith(schema, data, name);
}

export async function writePainPoints(
  cacheDir: string,
  painPoints: PainPoint[],
): Promise<void> {
  await writeJsonArtifact(cacheDir, "painpoints.json", painPoints);
}

export async function readPainPoints(cacheDir: string): Promise<PainPoint[]> {
  return readJsonArtifact(
    cacheDir,
    "painpoints.json",
    z.array(painPointSchema),
    "pain2prd analyze",
  );
}

export async function writeClusters(
  cacheDir: string,
  clusters: Cluster[],
): Promise<void> {
  await writeJsonArtifact(cacheDir, "clusters.json", clusters);
}

export async function readClusters(cacheDir: string): Promise<Cluster[]> {
  return readJsonArtifact(
    cacheDir,
    "clusters.json",
    z.array(clusterSchema),
    "pain2prd analyze",
  );
}

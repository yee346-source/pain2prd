import type { Pain2PrdConfig } from "../config";
import type { RawDoc, SourceName } from "../types";
import { collectDiscord } from "./discord";
import { collectHackernews } from "./hackernews";
import { collectReddit } from "./reddit";
import type { CollectContext } from "./types";

export interface CollectFailure {
  source: SourceName;
  error: string;
}

export interface CollectResult {
  docs: RawDoc[];
  failures: CollectFailure[];
}

/**
 * Run every configured source. One broken source never kills the run:
 * its failure is recorded with an actionable message and the rest proceed.
 */
export async function collectAll(
  config: Pain2PrdConfig,
  context: Partial<CollectContext> = {},
): Promise<CollectResult> {
  const ctx: CollectContext = { topic: config.topic, ...context };

  const runs: Array<[SourceName, () => Promise<RawDoc[]>]> = [];
  if (config.sources.hackernews) {
    const sourceConfig = config.sources.hackernews;
    runs.push(["hackernews", () => collectHackernews(sourceConfig, ctx)]);
  }
  if (config.sources.reddit) {
    const sourceConfig = config.sources.reddit;
    runs.push(["reddit", () => collectReddit(sourceConfig, ctx)]);
  }
  if (config.sources.discord) {
    const sourceConfig = config.sources.discord;
    runs.push(["discord", () => collectDiscord(sourceConfig, ctx)]);
  }

  const docs: RawDoc[] = [];
  const failures: CollectFailure[] = [];
  const seen = new Set<string>();

  for (const [source, run] of runs) {
    try {
      for (const doc of await run()) {
        if (!seen.has(doc.id)) {
          seen.add(doc.id);
          docs.push(doc);
        }
      }
    } catch (error) {
      failures.push({
        source,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { docs, failures };
}

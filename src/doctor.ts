import { CACHE_DIR } from "./cache";
import type { Pain2PrdConfig } from "./config";
import { resolveModel } from "./llm";
import { collectDiscord } from "./sources/discord";
import { collectHackernews } from "./sources/hackernews";
import { collectReddit } from "./sources/reddit";
import type { CollectContext } from "./sources/types";
import type { RawDoc } from "./types";
import { checkForUpdate } from "./update";

export interface DoctorCheck {
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface DoctorOptions {
  env?: NodeJS.ProcessEnv | undefined;
  fetchImpl?: typeof fetch | undefined;
  currentVersion?: string | undefined;
  cacheDir?: string | undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function probe(
  name: string,
  run: () => Promise<RawDoc[]>,
  detailOnPass: string,
): Promise<DoctorCheck> {
  try {
    await run();
    return { name, status: "pass", detail: detailOnPass };
  } catch (error) {
    return { name, status: "fail", detail: errorMessage(error) };
  }
}

/**
 * Preflight checks: is the LLM key present, is each configured source
 * reachable with the current credentials, and is this version current?
 * Every failure carries the fix in its detail text.
 */
export async function runDoctor(
  config: Pain2PrdConfig,
  options: DoctorOptions = {},
): Promise<DoctorCheck[]> {
  const env = options.env ?? process.env;
  const checks: DoctorCheck[] = [];
  const ctx: CollectContext = {
    topic: config.topic,
    env,
    fetchImpl: options.fetchImpl,
    politeDelayMs: 0,
  };

  try {
    const resolved = resolveModel(config.llm, env);
    const keyInfo = resolved.apiKeyEnv
      ? ` (key from ${resolved.apiKeyEnv})`
      : " (no key needed)";
    checks.push({
      name: "llm",
      status: "pass",
      detail: `model ${resolved.modelId} via ${resolved.provider}${keyInfo}`,
    });
  } catch (error) {
    checks.push({ name: "llm", status: "fail", detail: errorMessage(error) });
  }

  if (config.sources.hackernews) {
    checks.push(
      await probe(
        "source:hackernews",
        () => collectHackernews({ queries: [config.topic], limit: 1 }, ctx),
        "Algolia API reachable, no auth needed",
      ),
    );
  }
  if (config.sources.reddit) {
    const subreddits = config.sources.reddit.subreddits;
    checks.push(
      await probe(
        "source:reddit",
        () =>
          collectReddit({ subreddits, queries: [config.topic], limit: 1 }, ctx),
        env.REDDIT_CLIENT_ID
          ? "reachable via OAuth"
          : "reachable via public endpoints",
      ),
    );
  }
  if (config.sources.discord) {
    const channels = config.sources.discord.channels.slice(0, 1);
    checks.push(
      await probe(
        "source:discord",
        () => collectDiscord({ channels, limit: 1 }, ctx),
        "bot token accepted, channel readable",
      ),
    );
  }

  if (options.currentVersion) {
    const update = await checkForUpdate({
      currentVersion: options.currentVersion,
      cacheDir: options.cacheDir ?? CACHE_DIR,
      fetchImpl: options.fetchImpl,
      env,
    });
    checks.push(
      update
        ? {
            name: "version",
            status: "warn",
            detail: `pain2prd ${update.latest} is available (you have ${update.current}). Update to get the latest scraper fixes.`,
          }
        : { name: "version", status: "pass", detail: "up to date" },
    );
  }

  return checks;
}

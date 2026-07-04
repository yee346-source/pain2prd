import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export interface UpdateInfo {
  current: string;
  latest: string;
}

export interface UpdateCheckOptions {
  currentVersion: string;
  cacheDir: string;
  fetchImpl?: typeof fetch | undefined;
  env?: NodeJS.ProcessEnv | undefined;
  now?: number | undefined;
}

const CACHE_FILE = "update-check.json";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const cacheSchema = z.object({ checkedAt: z.number(), latest: z.string() });
const registrySchema = z.object({ version: z.string() });

function isNewer(latest: string, current: string): boolean {
  const a = latest.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = current.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) {
      return diff > 0;
    }
  }
  return false;
}

/**
 * Scraper fixes only help users who know to update. Check the npm registry
 * for a newer version at most once a day. Never throws and never blocks the
 * pipeline: any failure just means no notice this run.
 */
export async function checkForUpdate(
  options: UpdateCheckOptions,
): Promise<UpdateInfo | null> {
  const { currentVersion, cacheDir } = options;
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now();

  if (env.PAIN2PRD_NO_UPDATE_CHECK) {
    return null;
  }

  try {
    let latest: string | undefined;

    try {
      const cached = cacheSchema.parse(
        JSON.parse(await readFile(join(cacheDir, CACHE_FILE), "utf8")),
      );
      if (now - cached.checkedAt < ONE_DAY_MS) {
        latest = cached.latest;
      }
    } catch {
      // No usable cache; fall through to a registry request.
    }

    if (!latest) {
      const response = await fetchImpl(
        "https://registry.npmjs.org/pain2prd/latest",
        {
          signal: AbortSignal.timeout(2000),
        },
      );
      if (!response.ok) {
        return null;
      }
      latest = registrySchema.parse(await response.json()).version;
      await mkdir(cacheDir, { recursive: true });
      await writeFile(
        join(cacheDir, CACHE_FILE),
        JSON.stringify({ checkedAt: now, latest }),
        "utf8",
      );
    }

    return isNewer(latest, currentVersion)
      ? { current: currentVersion, latest }
      : null;
  } catch {
    return null;
  }
}

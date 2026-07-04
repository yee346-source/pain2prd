import type { SourceName } from "../types";

/** A source failed in a way the user can act on. Message must say how. */
export class SourceError extends Error {
  constructor(
    public readonly source: SourceName,
    message: string,
  ) {
    super(message);
  }
}

/** Shared context passed to every adapter. Injectable for tests. */
export interface CollectContext {
  /** The research topic, used as the default query where none is configured. */
  topic: string;
  env?: NodeJS.ProcessEnv | undefined;
  fetchImpl?: typeof fetch | undefined;
  /** Pause between consecutive requests to the same host. 0 in tests. */
  politeDelayMs?: number | undefined;
}

export const USER_AGENT =
  "pain2prd (+https://github.com/yee346-source/pain2prd)";

export function shapeError(source: SourceName, detail: string): SourceError {
  return new SourceError(
    source,
    `unexpected ${source} API response (${detail}). The API may have changed; check for a pain2prd update: pnpm add -g pain2prd@latest`,
  );
}

export async function politePause(ms: number): Promise<void> {
  if (ms > 0) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}

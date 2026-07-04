import { z } from "zod";
import type { RedditSourceConfig } from "../config";
import type { RawDoc } from "../types";
import {
  type CollectContext,
  politePause,
  SourceError,
  shapeError,
  USER_AGENT,
} from "./types";

const postSchema = z.object({
  data: z.object({
    id: z.string(),
    permalink: z.string(),
    title: z.string(),
    selftext: z.string().nullish(),
    author: z.string().nullish(),
    created_utc: z.number(),
    score: z.number().nullish(),
  }),
});

const listingSchema = z.object({
  data: z.object({
    children: z.array(postSchema),
    after: z.string().nullish(),
  }),
});

const tokenSchema = z.object({ access_token: z.string() });

const AUTH_HINT =
  "Create a free script app at https://www.reddit.com/prefs/apps and set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET in .env for reliable access.";

async function maybeOAuthToken(
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
): Promise<string | undefined> {
  const id = env.REDDIT_CLIENT_ID;
  const secret = env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) {
    return undefined;
  }
  const response = await fetchImpl(
    "https://www.reddit.com/api/v1/access_token",
    {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": USER_AGENT,
      },
      body: "grant_type=client_credentials",
    },
  );
  if (!response.ok) {
    throw new SourceError(
      "reddit",
      `Reddit OAuth failed with ${response.status}. Check REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET.`,
    );
  }
  const parsed = tokenSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw shapeError("reddit", "unexpected OAuth token response");
  }
  return parsed.data.access_token;
}

function postToDoc(post: z.infer<typeof postSchema>): RawDoc {
  const { data } = post;
  const body = data.selftext?.trim() ? data.selftext.trim() : data.title;
  return {
    id: `reddit:${data.id}`,
    source: "reddit",
    url: `https://www.reddit.com${data.permalink}`,
    title: data.title,
    body,
    author: data.author ?? "unknown",
    createdAt: new Date(data.created_utc * 1000).toISOString(),
    ...(data.score == null ? {} : { score: data.score }),
  };
}

/**
 * Search subreddits for posts. Uses public JSON endpoints by default and
 * switches to OAuth automatically when script-app credentials are present.
 */
export async function collectReddit(
  config: RedditSourceConfig,
  context: CollectContext,
): Promise<RawDoc[]> {
  const fetchImpl = context.fetchImpl ?? fetch;
  const env = context.env ?? process.env;
  const delay = context.politeDelayMs ?? 1100;
  const queries = config.queries.length > 0 ? config.queries : [context.topic];

  const token = await maybeOAuthToken(env, fetchImpl);
  const base = token ? "https://oauth.reddit.com" : "https://www.reddit.com";

  const docs: RawDoc[] = [];
  const seen = new Set<string>();
  let firstRequest = true;

  for (const subreddit of config.subreddits) {
    for (const query of queries) {
      if (docs.length >= config.limit) {
        break;
      }
      if (!firstRequest) {
        await politePause(delay);
      }
      firstRequest = false;

      const url = new URL(`${base}/r/${subreddit}/search.json`);
      url.searchParams.set("q", query);
      url.searchParams.set("restrict_sr", "1");
      url.searchParams.set("sort", "relevance");
      url.searchParams.set("t", "year");
      url.searchParams.set("limit", String(Math.min(config.limit, 100)));

      const headers: Record<string, string> = { "user-agent": USER_AGENT };
      if (token) {
        headers.authorization = `Bearer ${token}`;
      }

      const response = await fetchImpl(url, { headers });
      if (response.status === 403 || response.status === 429) {
        throw new SourceError(
          "reddit",
          `Reddit returned ${response.status}: unauthenticated access is throttled. ${AUTH_HINT}`,
        );
      }
      if (!response.ok) {
        throw new SourceError(
          "reddit",
          `Reddit API returned ${response.status}. ${AUTH_HINT}`,
        );
      }
      const parsed = listingSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw shapeError(
          "reddit",
          parsed.error.issues[0]?.message ?? "invalid shape",
        );
      }

      for (const post of parsed.data.data.children) {
        if (docs.length >= config.limit) {
          break;
        }
        const doc = postToDoc(post);
        if (!seen.has(doc.id)) {
          seen.add(doc.id);
          docs.push(doc);
        }
      }
    }
  }
  return docs;
}

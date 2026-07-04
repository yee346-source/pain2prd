import { z } from "zod";
import type { HackernewsSourceConfig } from "../config";
import type { RawDoc } from "../types";
import {
  type CollectContext,
  politePause,
  SourceError,
  shapeError,
} from "./types";

const hitSchema = z.object({
  objectID: z.string(),
  author: z.string().nullish(),
  created_at: z.string(),
  title: z.string().nullish(),
  story_title: z.string().nullish(),
  story_text: z.string().nullish(),
  comment_text: z.string().nullish(),
  points: z.number().nullish(),
});

const responseSchema = z.object({
  hits: z.array(hitSchema),
  nbPages: z.number(),
  page: z.number(),
});

/** Algolia returns HTML in text fields; PRD evidence wants plain text. */
function cleanText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hitToDoc(hit: z.infer<typeof hitSchema>): RawDoc | undefined {
  const body = cleanText(hit.comment_text ?? hit.story_text ?? "");
  const title = hit.title ?? hit.story_title;
  if (!body && !title) {
    return undefined;
  }
  return {
    id: `hackernews:${hit.objectID}`,
    source: "hackernews",
    url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
    ...(title ? { title } : {}),
    body: body || cleanText(title ?? ""),
    author: hit.author ?? "unknown",
    createdAt: hit.created_at,
    ...(hit.points == null ? {} : { score: hit.points }),
  };
}

/** Search Hacker News stories and comments via the free Algolia API. No auth needed. */
export async function collectHackernews(
  config: HackernewsSourceConfig,
  context: CollectContext,
): Promise<RawDoc[]> {
  const fetchImpl = context.fetchImpl ?? fetch;
  const delay = context.politeDelayMs ?? 200;
  const docs: RawDoc[] = [];
  const seen = new Set<string>();
  let firstRequest = true;

  for (const query of config.queries) {
    let page = 0;
    let nbPages = 1;
    while (page < nbPages && docs.length < config.limit) {
      if (!firstRequest) {
        await politePause(delay);
      }
      firstRequest = false;

      const url = new URL("https://hn.algolia.com/api/v1/search");
      url.searchParams.set("query", query);
      url.searchParams.set("tags", "(story,comment)");
      url.searchParams.set("hitsPerPage", String(Math.min(config.limit, 100)));
      url.searchParams.set("page", String(page));

      const response = await fetchImpl(url);
      if (!response.ok) {
        throw new SourceError(
          "hackernews",
          `Hacker News (Algolia) API returned ${response.status}. It needs no auth; this is usually transient, try again in a minute.`,
        );
      }
      const parsed = responseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw shapeError(
          "hackernews",
          parsed.error.issues[0]?.message ?? "invalid shape",
        );
      }

      nbPages = parsed.data.nbPages;
      for (const hit of parsed.data.hits) {
        if (docs.length >= config.limit) {
          break;
        }
        const doc = hitToDoc(hit);
        if (doc && !seen.has(doc.id)) {
          seen.add(doc.id);
          docs.push(doc);
        }
      }
      page += 1;
    }
  }
  return docs;
}

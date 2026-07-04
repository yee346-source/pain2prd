import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";
import { collectAll } from "../src/sources/index";
import { fetchRouter, jsonResponse } from "./helpers";

const hnPage = {
  hits: [
    {
      objectID: "1",
      author: "a",
      created_at: "2026-06-01T12:00:00Z",
      comment_text: "pain",
      story_id: 2,
    },
  ],
  nbPages: 1,
  page: 0,
};

describe("collectAll", () => {
  it("keeps healthy sources when one source fails", async () => {
    const config = parseConfig(`
topic: note taking
sources:
  hackernews:
    queries: ["note"]
  reddit:
    subreddits: [notetaking]
`);
    const { fetchImpl } = fetchRouter([
      ["hn.algolia.com", () => jsonResponse(hnPage)],
      ["search.json", () => jsonResponse({ message: "Forbidden" }, 403)],
    ]);

    const result = await collectAll(config, {
      fetchImpl,
      politeDelayMs: 0,
      env: {},
    });

    expect(result.docs).toHaveLength(1);
    expect(result.docs[0]?.source).toBe("hackernews");
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.source).toBe("reddit");
    expect(result.failures[0]?.error).toMatch(/REDDIT_CLIENT_ID/);
  });
});

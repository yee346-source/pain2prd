import { describe, expect, it } from "vitest";
import { collectHackernews } from "../src/sources/hackernews";
import { SourceError } from "../src/sources/types";
import { fetchRouter, jsonResponse } from "./helpers";

const page0 = {
  hits: [
    {
      objectID: "40000001",
      author: "alice",
      created_at: "2026-06-01T12:00:00Z",
      title: "Ask HN: Why is note taking still broken?",
      story_text: "I have tried &amp; abandoned <i>dozens</i> of apps.",
      points: 120,
    },
    {
      objectID: "40000002",
      author: "bob",
      created_at: "2026-06-02T12:00:00Z",
      story_title: "Ask HN: Why is note taking still broken?",
      comment_text: "Sync conflicts eat my notes&#x27; edits constantly.",
      story_id: 40000001,
    },
    {
      objectID: "40000003",
      author: "carol",
      created_at: "2026-06-03T12:00:00Z",
      comment_text: null,
    },
  ],
  nbPages: 2,
  page: 0,
};

const page1 = {
  hits: [
    {
      objectID: "40000004",
      author: "dave",
      created_at: "2026-06-04T12:00:00Z",
      comment_text: "Search never finds the note I need.",
      story_id: 40000001,
    },
  ],
  nbPages: 2,
  page: 1,
};

describe("collectHackernews", () => {
  it("maps stories and comments, strips html, and skips empty hits", async () => {
    const { fetchImpl } = fetchRouter([
      ["page=1", () => jsonResponse(page1)],
      ["hn.algolia.com", () => jsonResponse(page0)],
    ]);
    const docs = await collectHackernews(
      { queries: ["note taking"], limit: 10 },
      { topic: "note taking apps", fetchImpl, politeDelayMs: 0 },
    );

    expect(docs).toHaveLength(3);
    const [story, comment] = docs;
    expect(story?.id).toBe("hackernews:40000001");
    expect(story?.url).toBe("https://news.ycombinator.com/item?id=40000001");
    expect(story?.title).toBe("Ask HN: Why is note taking still broken?");
    expect(story?.body).toBe("I have tried & abandoned dozens of apps.");
    expect(story?.score).toBe(120);
    expect(comment?.body).toBe(
      "Sync conflicts eat my notes' edits constantly.",
    );
    expect(comment?.title).toBe("Ask HN: Why is note taking still broken?");
  });

  it("stops paginating once the limit is reached", async () => {
    const { fetchImpl, requests } = fetchRouter([
      ["page=1", () => jsonResponse(page1)],
      ["hn.algolia.com", () => jsonResponse(page0)],
    ]);
    const docs = await collectHackernews(
      { queries: ["note taking"], limit: 2 },
      { topic: "note taking apps", fetchImpl, politeDelayMs: 0 },
    );
    expect(docs).toHaveLength(2);
    expect(requests).toHaveLength(1);
  });

  it("throws a SourceError pointing at updates when the shape changed", async () => {
    const { fetchImpl } = fetchRouter([
      ["hn.algolia.com", () => jsonResponse({ surprise: true })],
    ]);
    await expect(
      collectHackernews(
        { queries: ["x"], limit: 10 },
        { topic: "x", fetchImpl, politeDelayMs: 0 },
      ),
    ).rejects.toThrow(SourceError);
  });
});

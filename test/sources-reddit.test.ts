import { describe, expect, it } from "vitest";
import { collectReddit } from "../src/sources/reddit";
import { SourceError } from "../src/sources/types";
import { fetchRouter, jsonResponse } from "./helpers";

const searchPage = {
  data: {
    children: [
      {
        data: {
          id: "abc123",
          permalink: "/r/notetaking/comments/abc123/why_is_sync_so_bad/",
          title: "Why is sync so bad in every note app?",
          selftext:
            "I lose edits every week. Happy to pay for something that just works.",
          author: "u_frustrated",
          created_utc: 1780000000,
          score: 45,
        },
      },
    ],
    after: null,
  },
};

describe("collectReddit", () => {
  it("maps posts from subreddit search", async () => {
    const { fetchImpl, requests } = fetchRouter([
      [
        "www.reddit.com/r/notetaking/search.json",
        () => jsonResponse(searchPage),
      ],
    ]);
    const docs = await collectReddit(
      { subreddits: ["notetaking"], queries: ["sync"], limit: 10 },
      { topic: "note taking apps", fetchImpl, politeDelayMs: 0 },
    );

    expect(docs).toHaveLength(1);
    const doc = docs[0];
    expect(doc?.id).toBe("reddit:abc123");
    expect(doc?.url).toBe(
      "https://www.reddit.com/r/notetaking/comments/abc123/why_is_sync_so_bad/",
    );
    expect(doc?.title).toBe("Why is sync so bad in every note app?");
    expect(doc?.body).toContain("I lose edits");
    expect(doc?.author).toBe("u_frustrated");
    expect(doc?.score).toBe(45);
    expect(new Date(doc?.createdAt ?? "").getTime()).toBe(1780000000 * 1000);
    expect(requests[0]?.url).toContain("q=sync");
    const headers = requests[0]?.init?.headers as Record<string, string>;
    expect(headers["user-agent"]).toContain("pain2prd");
  });

  it("falls back to the topic as query when none are configured", async () => {
    const { fetchImpl, requests } = fetchRouter([
      ["search.json", () => jsonResponse(searchPage)],
    ]);
    await collectReddit(
      { subreddits: ["notetaking"], queries: [], limit: 10 },
      { topic: "note taking apps", fetchImpl, politeDelayMs: 0 },
    );
    expect(requests[0]?.url).toContain("q=note+taking+apps");
  });

  it("dedupes the same post found via different queries", async () => {
    const { fetchImpl } = fetchRouter([
      ["search.json", () => jsonResponse(searchPage)],
    ]);
    const docs = await collectReddit(
      { subreddits: ["notetaking"], queries: ["sync", "backup"], limit: 10 },
      { topic: "x", fetchImpl, politeDelayMs: 0 },
    );
    expect(docs).toHaveLength(1);
  });

  it("explains OAuth setup on 403", async () => {
    const { fetchImpl } = fetchRouter([
      ["search.json", () => jsonResponse({ message: "Forbidden" }, 403)],
    ]);
    await expect(
      collectReddit(
        { subreddits: ["notetaking"], queries: ["sync"], limit: 10 },
        { topic: "x", fetchImpl, politeDelayMs: 0 },
      ),
    ).rejects.toThrow(/REDDIT_CLIENT_ID/);
  });

  it("uses OAuth when credentials are present", async () => {
    const { fetchImpl, requests } = fetchRouter([
      [
        "api/v1/access_token",
        () => jsonResponse({ access_token: "tok", expires_in: 3600 }),
      ],
      ["oauth.reddit.com", () => jsonResponse(searchPage)],
    ]);
    const docs = await collectReddit(
      { subreddits: ["notetaking"], queries: ["sync"], limit: 10 },
      {
        topic: "x",
        fetchImpl,
        politeDelayMs: 0,
        env: { REDDIT_CLIENT_ID: "id", REDDIT_CLIENT_SECRET: "secret" },
      },
    );
    expect(docs).toHaveLength(1);
    expect(requests.some((r) => r.url.includes("oauth.reddit.com"))).toBe(true);
  });

  it("throws a SourceError when the shape changed", async () => {
    const { fetchImpl } = fetchRouter([
      ["search.json", () => jsonResponse({ nope: 1 })],
    ]);
    await expect(
      collectReddit(
        { subreddits: ["notetaking"], queries: ["sync"], limit: 10 },
        { topic: "x", fetchImpl, politeDelayMs: 0 },
      ),
    ).rejects.toThrow(SourceError);
  });
});

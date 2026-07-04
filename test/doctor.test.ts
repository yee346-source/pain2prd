import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";
import { runDoctor } from "../src/doctor";
import { fetchRouter, jsonResponse } from "./helpers";

const hnPage = { hits: [], nbPages: 1, page: 0 };

describe("runDoctor", () => {
  it("checks llm key, probes sources, and reports actionable failures", async () => {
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
      ["registry.npmjs.org", () => jsonResponse({ version: "0.1.0" })],
    ]);

    const checks = await runDoctor(config, {
      env: {},
      fetchImpl,
      currentVersion: "0.1.0",
    });

    const byName = new Map(checks.map((check) => [check.name, check]));
    expect(byName.get("llm")?.status).toBe("fail");
    expect(byName.get("llm")?.detail).toMatch(/ANTHROPIC_API_KEY/);
    expect(byName.get("source:hackernews")?.status).toBe("pass");
    expect(byName.get("source:reddit")?.status).toBe("fail");
    expect(byName.get("source:reddit")?.detail).toMatch(/REDDIT_CLIENT_ID/);
  });

  it("passes the llm check when the key is present", async () => {
    const config = parseConfig(`
topic: x
sources:
  hackernews:
    queries: ["x"]
`);
    const { fetchImpl } = fetchRouter([
      ["hn.algolia.com", () => jsonResponse(hnPage)],
      ["registry.npmjs.org", () => jsonResponse({ version: "0.1.0" })],
    ]);

    const checks = await runDoctor(config, {
      env: { ANTHROPIC_API_KEY: "sk-test" },
      fetchImpl,
      currentVersion: "0.1.0",
    });

    expect(checks.find((check) => check.name === "llm")?.status).toBe("pass");
  });
});

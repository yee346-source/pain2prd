import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";

const minimalYaml = `
topic: note taking apps
sources:
  hackernews:
    queries: ["note taking"]
`;

describe("parseConfig", () => {
  it("parses a minimal config and applies defaults", () => {
    const config = parseConfig(minimalYaml);
    expect(config.topic).toBe("note taking apps");
    expect(config.sources.hackernews?.queries).toEqual(["note taking"]);
    expect(config.sources.hackernews?.limit).toBe(100);
    expect(config.llm.model).toBe("anthropic/claude-sonnet-5");
    expect(config.output.dir).toBe("./prd");
  });

  it("rejects a config without a topic", () => {
    expect(() =>
      parseConfig(`sources:\n  hackernews:\n    queries: ["x"]`),
    ).toThrow(/topic/);
  });

  it("rejects a config with no sources", () => {
    expect(() => parseConfig(`topic: x\nsources: {}`)).toThrow(
      /at least one source/i,
    );
  });

  it("rejects an llm model without a provider prefix", () => {
    const yaml = `${minimalYaml}\nllm:\n  model: claude-sonnet-5`;
    expect(() => parseConfig(yaml)).toThrow(/provider\/model/);
  });

  it("accepts custom OpenAI-compatible providers", () => {
    const yaml = `${minimalYaml}
llm:
  model: myprovider/some-model
  providers:
    myprovider:
      baseURL: https://api.example.com/v1
      apiKeyEnv: MYPROVIDER_API_KEY
`;
    const config = parseConfig(yaml);
    expect(config.llm.providers.myprovider?.baseURL).toBe(
      "https://api.example.com/v1",
    );
    expect(config.llm.providers.myprovider?.apiKeyEnv).toBe(
      "MYPROVIDER_API_KEY",
    );
  });

  it("parses a full config with all three sources", () => {
    const yaml = `
topic: ai coding agents
sources:
  reddit:
    subreddits: [SaaS, indiehackers]
    queries: ["frustrating"]
    limit: 50
  discord:
    channels: ["123456789"]
    limit: 200
  hackernews:
    queries: ["Ask HN"]
llm:
  model: openrouter/qwen3-coder
output:
  dir: ./out
`;
    const config = parseConfig(yaml);
    expect(config.sources.reddit?.subreddits).toEqual(["SaaS", "indiehackers"]);
    expect(config.sources.discord?.channels).toEqual(["123456789"]);
    expect(config.sources.discord?.limit).toBe(200);
    expect(config.llm.model).toBe("openrouter/qwen3-coder");
    expect(config.output.dir).toBe("./out");
  });

  it("reports the invalid field path in the error message", () => {
    const yaml = `${minimalYaml.replace('["note taking"]', "[]")}`;
    expect(() => parseConfig(yaml)).toThrow(/hackernews.*queries/);
  });
});

import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseConfig } from "../src/config";
import { generateStructured, LlmError, resolveModel } from "../src/llm";

function llmConfig(model: string, providersBlock = "") {
  const yaml = `
topic: x
sources:
  hackernews:
    queries: ["x"]
llm:
  model: ${model}
${providersBlock}`;
  return parseConfig(yaml).llm;
}

describe("resolveModel", () => {
  it("resolves a native anthropic model when its key is present", () => {
    const resolved = resolveModel(llmConfig("anthropic/claude-sonnet-5"), {
      ANTHROPIC_API_KEY: "sk-test",
    });
    expect(resolved.provider).toBe("anthropic");
    expect(resolved.modelId).toBe("claude-sonnet-5");
    expect(resolved.apiKeyEnv).toBe("ANTHROPIC_API_KEY");
    expect(resolved.model).toBeDefined();
  });

  it("throws an actionable error naming the missing env var", () => {
    expect(() =>
      resolveModel(llmConfig("anthropic/claude-sonnet-5"), {}),
    ).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("resolves a built-in OpenAI-compatible provider", () => {
    const resolved = resolveModel(llmConfig("deepseek/deepseek-chat"), {
      DEEPSEEK_API_KEY: "sk-test",
    });
    expect(resolved.provider).toBe("deepseek");
    expect(resolved.modelId).toBe("deepseek-chat");
  });

  it("resolves ollama without any api key", () => {
    const resolved = resolveModel(llmConfig("ollama/llama3.3"), {});
    expect(resolved.provider).toBe("ollama");
    expect(resolved.apiKeyEnv).toBeUndefined();
  });

  it("keeps slashes in the model id after the first one", () => {
    const resolved = resolveModel(llmConfig("openrouter/qwen/qwen3-coder"), {
      OPENROUTER_API_KEY: "sk-test",
    });
    expect(resolved.provider).toBe("openrouter");
    expect(resolved.modelId).toBe("qwen/qwen3-coder");
  });

  it("resolves a custom provider declared in the config", () => {
    const providersBlock = `  providers:
    myprovider:
      baseURL: https://api.example.com/v1
      apiKeyEnv: MYPROVIDER_API_KEY`;
    const resolved = resolveModel(
      llmConfig("myprovider/some-model", providersBlock),
      {
        MYPROVIDER_API_KEY: "sk-test",
      },
    );
    expect(resolved.provider).toBe("myprovider");
    expect(resolved.apiKeyEnv).toBe("MYPROVIDER_API_KEY");
  });

  it("names the custom provider env var when it is missing", () => {
    const providersBlock = `  providers:
    myprovider:
      baseURL: https://api.example.com/v1
      apiKeyEnv: MYPROVIDER_API_KEY`;
    expect(() =>
      resolveModel(llmConfig("myprovider/some-model", providersBlock), {}),
    ).toThrow(/MYPROVIDER_API_KEY/);
  });

  it("lets a custom provider override a built-in one", () => {
    const providersBlock = `  providers:
    deepseek:
      baseURL: https://myproxy.example.com/v1
      apiKeyEnv: MY_DEEPSEEK_KEY`;
    const resolved = resolveModel(
      llmConfig("deepseek/deepseek-chat", providersBlock),
      {
        MY_DEEPSEEK_KEY: "sk-test",
      },
    );
    expect(resolved.apiKeyEnv).toBe("MY_DEEPSEEK_KEY");
  });

  it("lists known providers when the prefix is unknown", () => {
    expect(() => resolveModel(llmConfig("nosuch/model"), {})).toThrow(
      /anthropic.*deepseek/s,
    );
  });
});

describe("generateStructured", () => {
  const usage = {
    inputTokens: {
      total: 10,
      noCache: 10,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 20, text: 20, reasoning: undefined },
  };

  function mockModelReturning(text: string) {
    return new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text" as const, text }],
        finishReason: { unified: "stop" as const, raw: undefined },
        usage,
        warnings: [],
      }),
    });
  }

  it("returns the schema-validated object", async () => {
    const result = await generateStructured({
      model: mockModelReturning(`{"greeting":"hi"}`),
      schema: z.object({ greeting: z.string() }),
      instructions: "greet",
      prompt: "say hi",
    });
    expect(result).toEqual({ greeting: "hi" });
  });

  it("wraps model failures in LlmError", async () => {
    await expect(
      generateStructured({
        model: mockModelReturning("this is not json"),
        schema: z.object({ greeting: z.string() }),
        instructions: "greet",
        prompt: "say hi",
        maxRetries: 0,
      }),
    ).rejects.toThrow(LlmError);
  });
});

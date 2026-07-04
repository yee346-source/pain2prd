import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, type LanguageModel, Output } from "ai";
import type { z } from "zod";
import type { Pain2PrdConfig } from "./config";

export class LlmError extends Error {}

type ProviderFactory = (apiKey: string, modelId: string) => LanguageModel;

/** Providers with dedicated AI SDK packages. */
const NATIVE_PROVIDERS: Record<
  string,
  { apiKeyEnv: string; create: ProviderFactory }
> = {
  anthropic: {
    apiKeyEnv: "ANTHROPIC_API_KEY",
    create: (apiKey, modelId) => createAnthropic({ apiKey })(modelId),
  },
  openai: {
    apiKeyEnv: "OPENAI_API_KEY",
    create: (apiKey, modelId) => createOpenAI({ apiKey })(modelId),
  },
  google: {
    apiKeyEnv: "GOOGLE_GENERATIVE_AI_API_KEY",
    create: (apiKey, modelId) => createGoogle({ apiKey })(modelId),
  },
};

export interface CompatibleProviderSpec {
  baseURL: string;
  /** Env var holding the API key. Omitted for keyless providers like local Ollama. */
  apiKeyEnv?: string | undefined;
}

/** Built-in OpenAI-compatible providers. Anything else works via config llm.providers. */
export const COMPATIBLE_PROVIDERS: Record<string, CompatibleProviderSpec> = {
  openrouter: {
    baseURL: "https://openrouter.ai/api/v1",
    apiKeyEnv: "OPENROUTER_API_KEY",
  },
  deepseek: {
    baseURL: "https://api.deepseek.com/v1",
    apiKeyEnv: "DEEPSEEK_API_KEY",
  },
  qwen: {
    baseURL: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    apiKeyEnv: "DASHSCOPE_API_KEY",
  },
  glm: { baseURL: "https://api.z.ai/api/paas/v4", apiKeyEnv: "ZHIPU_API_KEY" },
  groq: {
    baseURL: "https://api.groq.com/openai/v1",
    apiKeyEnv: "GROQ_API_KEY",
  },
  mistral: {
    baseURL: "https://api.mistral.ai/v1",
    apiKeyEnv: "MISTRAL_API_KEY",
  },
  xai: { baseURL: "https://api.x.ai/v1", apiKeyEnv: "XAI_API_KEY" },
  moonshot: {
    baseURL: "https://api.moonshot.ai/v1",
    apiKeyEnv: "MOONSHOT_API_KEY",
  },
  ollama: { baseURL: "http://localhost:11434/v1" },
};

export function knownProviders(llm?: Pain2PrdConfig["llm"]): string[] {
  return [
    ...Object.keys(NATIVE_PROVIDERS),
    ...Object.keys(COMPATIBLE_PROVIDERS),
    ...Object.keys(llm?.providers ?? {}),
  ];
}

export interface ResolvedModel {
  model: LanguageModel;
  provider: string;
  modelId: string;
  apiKeyEnv?: string;
}

function requireKey(
  env: NodeJS.ProcessEnv,
  apiKeyEnv: string,
  provider: string,
): string {
  const key = env[apiKeyEnv];
  if (!key) {
    throw new LlmError(
      `provider "${provider}" needs the ${apiKeyEnv} environment variable. Set it in .env or your shell.`,
    );
  }
  return key;
}

function compatibleModel(
  provider: string,
  spec: CompatibleProviderSpec,
  modelId: string,
  env: NodeJS.ProcessEnv,
): ResolvedModel {
  const base = { provider, modelId };
  if (!spec.apiKeyEnv) {
    return {
      ...base,
      model: createOpenAICompatible({ name: provider, baseURL: spec.baseURL })(
        modelId,
      ),
    };
  }
  const apiKey = requireKey(env, spec.apiKeyEnv, provider);
  return {
    ...base,
    apiKeyEnv: spec.apiKeyEnv,
    model: createOpenAICompatible({
      name: provider,
      baseURL: spec.baseURL,
      apiKey,
    })(modelId),
  };
}

/**
 * Resolve a "provider/model" string to a concrete AI SDK model.
 * Custom providers from the config override built-ins of the same name.
 */
export function resolveModel(
  llm: Pain2PrdConfig["llm"],
  env: NodeJS.ProcessEnv = process.env,
): ResolvedModel {
  const slash = llm.model.indexOf("/");
  const provider = llm.model.slice(0, slash);
  const modelId = llm.model.slice(slash + 1);

  const custom = llm.providers[provider];
  if (custom) {
    return compatibleModel(provider, custom, modelId, env);
  }

  const native = NATIVE_PROVIDERS[provider];
  if (native) {
    const apiKey = requireKey(env, native.apiKeyEnv, provider);
    return {
      provider,
      modelId,
      apiKeyEnv: native.apiKeyEnv,
      model: native.create(apiKey, modelId),
    };
  }

  const compatible = COMPATIBLE_PROVIDERS[provider];
  if (compatible) {
    return compatibleModel(provider, compatible, modelId, env);
  }

  throw new LlmError(
    `unknown provider "${provider}". Known providers: ${knownProviders(llm).join(", ")}. ` +
      `Any OpenAI-compatible API works too: add it under llm.providers in your config.`,
  );
}

export interface StructuredCallOptions<T> {
  model: LanguageModel;
  schema: z.ZodType<T>;
  instructions: string;
  prompt: string;
  maxRetries?: number;
}

/** One structured LLM call: prompt in, schema-validated object out. */
export async function generateStructured<T>(
  options: StructuredCallOptions<T>,
): Promise<T> {
  const { model, schema, instructions, prompt, maxRetries } = options;
  try {
    const { output } = await generateText({
      model,
      instructions,
      prompt,
      output: Output.object({ schema }),
      ...(maxRetries === undefined ? {} : { maxRetries }),
    });
    return output;
  } catch (error) {
    throw new LlmError(
      `structured LLM call failed: ${(error as Error).message}`,
      {
        cause: error,
      },
    );
  }
}

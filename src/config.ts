import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const DEFAULT_MODEL = "anthropic/claude-sonnet-5";
export const DEFAULT_CONFIG_PATH = "pain2prd.config.yaml";

const limitSchema = z.number().int().positive().max(1000);

const redditSourceSchema = z.object({
  subreddits: z.array(z.string().min(1)).min(1),
  queries: z.array(z.string().min(1)).default([]),
  limit: limitSchema.default(100),
});

const hackernewsSourceSchema = z.object({
  queries: z.array(z.string().min(1)).min(1),
  limit: limitSchema.default(100),
});

const discordSourceSchema = z.object({
  channels: z.array(z.string().min(1)).min(1),
  limit: limitSchema.default(500),
});

const customProviderSchema = z.object({
  baseURL: z.url(),
  apiKeyEnv: z.string().min(1).optional(),
});

const llmSchema = z.object({
  model: z
    .string()
    .regex(
      /^[\w.-]+\/.+$/,
      'must be "provider/model", e.g. "anthropic/claude-sonnet-5"',
    ),
  providers: z.record(z.string(), customProviderSchema).default({}),
});

const configSchema = z.object({
  topic: z.string().min(1),
  sources: z
    .object({
      reddit: redditSourceSchema.optional(),
      discord: discordSourceSchema.optional(),
      hackernews: hackernewsSourceSchema.optional(),
    })
    .refine(
      (sources) => sources.reddit || sources.discord || sources.hackernews,
      {
        message:
          "configure at least one source (reddit, discord, or hackernews)",
      },
    ),
  llm: llmSchema.default({ model: DEFAULT_MODEL, providers: {} }),
  output: z
    .object({ dir: z.string().min(1).default("./prd") })
    .default({ dir: "./prd" }),
});

export type Pain2PrdConfig = z.infer<typeof configSchema>;
export type RedditSourceConfig = z.infer<typeof redditSourceSchema>;
export type HackernewsSourceConfig = z.infer<typeof hackernewsSourceSchema>;
export type DiscordSourceConfig = z.infer<typeof discordSourceSchema>;
export type CustomProviderConfig = z.infer<typeof customProviderSchema>;

export class ConfigError extends Error {}

/** Parse and validate a pain2prd YAML config. */
export function parseConfig(yamlText: string): Pain2PrdConfig {
  let data: unknown;
  try {
    data = parseYaml(yamlText);
  } catch (error) {
    throw new ConfigError(
      `config is not valid YAML: ${(error as Error).message}`,
    );
  }
  const result = configSchema.safeParse(data);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => {
      const path = issue.path.join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    });
    throw new ConfigError(`invalid config:\n  ${lines.join("\n  ")}`);
  }
  return result.data;
}

/** Load and validate the config file, with a friendly error if it is missing. */
export function loadConfig(path: string = DEFAULT_CONFIG_PATH): Pain2PrdConfig {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new ConfigError(
      `config file not found at "${path}". Run "pain2prd init" to create one.`,
    );
  }
  return parseConfig(text);
}

/** Load .env into process.env if present. Node native, no dotenv dependency. */
export function loadDotEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file. Environment variables may still be set directly.
  }
}

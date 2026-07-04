#!/usr/bin/env node
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { Command } from "commander";
import pc from "picocolors";
import { CACHE_DIR, CacheError } from "./cache";
import {
  ConfigError,
  DEFAULT_CONFIG_PATH,
  loadConfig,
  loadDotEnv,
} from "./config";
import { runDoctor } from "./doctor";
import { LlmError, resolveModel } from "./llm";
import { runAnalyze, runCollect, runPrd } from "./pipeline/run";
import type { CollectResult } from "./sources/index";
import { checkForUpdate } from "./update";

const pkg = createRequire(import.meta.url)("../package.json") as {
  version: string;
};

const STARTER_CONFIG = `# pain2prd configuration
# Docs: https://github.com/yee346-source/pain2prd

# What are you researching? Used in prompts and as the default search query.
topic: "note taking apps"

sources:
  # Hacker News needs no credentials. Great first run.
  hackernews:
    queries: ["note taking", "note apps"]
    limit: 100

  # Uncomment to search subreddits. Works without credentials at a low rate;
  # set REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET in .env for reliable access.
  # reddit:
  #   subreddits: [notetaking, productivity]
  #   queries: ["sync", "frustrating"]
  #   limit: 100

  # Uncomment to read Discord channels. Needs DISCORD_BOT_TOKEN in .env.
  # discord:
  #   channels: ["123456789012345678"]
  #   limit: 500

llm:
  # "provider/model". Works with anthropic, openai, google, openrouter,
  # deepseek, qwen, glm, groq, mistral, xai, moonshot, ollama, or any
  # OpenAI-compatible endpoint via the providers block below.
  model: anthropic/claude-sonnet-5
  # providers:
  #   myprovider:
  #     baseURL: https://api.example.com/v1
  #     apiKeyEnv: MYPROVIDER_API_KEY

output:
  dir: ./prd
`;

const STARTER_ENV = `# Set the key matching your llm.model provider prefix. One is enough.
ANTHROPIC_API_KEY=
# OPENAI_API_KEY=
# GOOGLE_GENERATIVE_AI_API_KEY=
# OPENROUTER_API_KEY=
# DEEPSEEK_API_KEY=

# Optional source credentials
# REDDIT_CLIENT_ID=
# REDDIT_CLIENT_SECRET=
# DISCORD_BOT_TOKEN=
`;

function fail(error: unknown): void {
  const message =
    error instanceof ConfigError ||
    error instanceof LlmError ||
    error instanceof CacheError ||
    error instanceof Error
      ? error.message
      : String(error);
  console.error(`${pc.red("error:")} ${message}`);
  process.exitCode = 1;
}

function reportCollect(result: CollectResult): void {
  console.log(`${pc.green("ok:")} collected ${result.docs.length} documents`);
  for (const failure of result.failures) {
    console.warn(
      `${pc.yellow(`warn: ${failure.source} skipped:`)} ${failure.error}`,
    );
  }
  if (result.docs.length === 0) {
    console.error(`${pc.red("error:")} no documents collected from any source`);
    process.exitCode = 1;
  }
}

async function printUpdateNotice(): Promise<void> {
  const update = await checkForUpdate({
    currentVersion: pkg.version,
    cacheDir: CACHE_DIR,
  });
  if (update) {
    console.warn(
      pc.yellow(
        `\nA newer pain2prd is available (${update.current} -> ${update.latest}). ` +
          `Update to get the latest scraper fixes.`,
      ),
    );
  }
}

const program = new Command();

program
  .name("pain2prd")
  .description(
    "Turn Reddit, Discord, and Hacker News pain points into a PRD draft",
  )
  .version(pkg.version)
  .option("-c, --config <path>", "path to config file", DEFAULT_CONFIG_PATH);

function configPath(): string {
  return program.opts<{ config: string }>().config;
}

program
  .command("init")
  .description(
    "scaffold pain2prd.config.yaml and .env.example in the current directory",
  )
  .action(async () => {
    if (existsSync(DEFAULT_CONFIG_PATH)) {
      console.log(
        `${DEFAULT_CONFIG_PATH} already exists, leaving it untouched.`,
      );
    } else {
      await writeFile(DEFAULT_CONFIG_PATH, STARTER_CONFIG, "utf8");
      console.log(`${pc.green("ok:")} wrote ${DEFAULT_CONFIG_PATH}`);
    }
    if (existsSync(".env") || existsSync(".env.example")) {
      console.log(".env(.example) already exists, leaving it untouched.");
    } else {
      await writeFile(".env.example", STARTER_ENV, "utf8");
      console.log(`${pc.green("ok:")} wrote .env.example`);
    }
    console.log("\nNext steps:");
    console.log("  1. Edit the topic and sources in pain2prd.config.yaml");
    console.log("  2. Copy .env.example to .env and set one LLM provider key");
    console.log("  3. Run: pain2prd doctor, then pain2prd run");
  });

program
  .command("doctor")
  .description(
    "preflight checks: config, LLM key, source reachability, version",
  )
  .action(async () => {
    try {
      loadDotEnv();
      const config = loadConfig(configPath());
      const checks = await runDoctor(config, { currentVersion: pkg.version });
      for (const check of checks) {
        const badge =
          check.status === "pass"
            ? pc.green("pass")
            : check.status === "warn"
              ? pc.yellow("warn")
              : pc.red("fail");
        console.log(`${badge}  ${check.name.padEnd(18)} ${check.detail}`);
      }
      if (checks.some((check) => check.status === "fail")) {
        process.exitCode = 1;
      }
    } catch (error) {
      fail(error);
    }
  });

program
  .command("collect")
  .description("scrape all configured sources into .pain2prd/raw.jsonl")
  .action(async () => {
    try {
      loadDotEnv();
      const config = loadConfig(configPath());
      reportCollect(await runCollect(config, CACHE_DIR));
      await printUpdateNotice();
    } catch (error) {
      fail(error);
    }
  });

program
  .command("analyze")
  .description("extract pain points from collected docs and cluster them")
  .action(async () => {
    try {
      loadDotEnv();
      const config = loadConfig(configPath());
      const { model } = resolveModel(config.llm);
      const result = await runAnalyze(config, model, CACHE_DIR, {
        onBatch: (done, total) =>
          console.log(`extracting pain points: batch ${done}/${total}`),
      });
      console.log(
        `${pc.green("ok:")} ${result.painPoints.length} pain points in ${result.clusters.length} clusters`,
      );
      for (const cluster of result.clusters) {
        console.log(
          `  ${cluster.id}  ${cluster.title} (${cluster.painPointIds.length})`,
        );
      }
      await printUpdateNotice();
    } catch (error) {
      fail(error);
    }
  });

program
  .command("prd")
  .description("write a PRD draft for the top (or chosen) cluster")
  .option("--cluster <id>", "cluster id from analyze, e.g. cl-2")
  .action(async (options: { cluster?: string }) => {
    try {
      loadDotEnv();
      const config = loadConfig(configPath());
      const { model } = resolveModel(config.llm);
      const result = await runPrd(config, model, CACHE_DIR, {
        clusterId: options.cluster,
      });
      console.log(
        `${pc.green("ok:")} PRD for ${result.clusterId} written to ${result.path}`,
      );
      await printUpdateNotice();
    } catch (error) {
      fail(error);
    }
  });

program
  .command("run")
  .description("collect, analyze, and write the PRD in one go")
  .action(async () => {
    try {
      loadDotEnv();
      const config = loadConfig(configPath());
      const { model } = resolveModel(config.llm);
      reportCollect(await runCollect(config, CACHE_DIR));
      if (process.exitCode === 1) {
        return;
      }
      const analyzed = await runAnalyze(config, model, CACHE_DIR, {
        onBatch: (done, total) =>
          console.log(`extracting pain points: batch ${done}/${total}`),
      });
      console.log(
        `${pc.green("ok:")} ${analyzed.painPoints.length} pain points in ${analyzed.clusters.length} clusters`,
      );
      const result = await runPrd(config, model, CACHE_DIR);
      console.log(
        `${pc.green("ok:")} PRD for ${result.clusterId} written to ${result.path}`,
      );
      await printUpdateNotice();
    } catch (error) {
      fail(error);
    }
  });

await program.parseAsync(process.argv);

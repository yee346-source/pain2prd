# pain2prd

Turn community pain points into PRD drafts.
pain2prd scrapes Reddit, Discord, and Hacker News discussions about a topic, uses an LLM to extract the pain points people are describing, clusters them into underlying problems, and writes a structured PRD markdown draft for the biggest cluster it found.

Built for indie hackers doing product discovery: point it at a topic, get evidence-backed problem statements instead of a blank page.

```
collect (reddit / discord / hackernews)
        │
        ▼
extract pain points (LLM)
        │
        ▼
cluster into problems (LLM)
        │
        ▼
synthesize + render PRD (LLM + markdown)
```

Every stage caches its output under `.pain2prd/`, so a rerun never re-pays the API cost of a stage that already succeeded.

## Quickstart

Install globally, or just run it with `npx`:

```bash
npm install -g pain2prd
# or, no install:
npx pain2prd init
```

Scaffold a config, set one API key, and run:

```bash
pain2prd init                       # writes pain2prd.config.yaml and .env.example
# edit pain2prd.config.yaml: set your topic
# edit .env: set ONE LLM key, e.g. ANTHROPIC_API_KEY=sk-...
pain2prd run
```

The fastest zero-friction first run uses the `hackernews` source (no credentials needed) plus any single LLM key.
Reddit and Discord need their own setup, covered below, but you can get a full PRD from Hacker News alone.

Output lands in `./prd/<slug>.md`.

## CLI command reference

| Command | Description |
| --- | --- |
| `pain2prd init` | Scaffold `pain2prd.config.yaml` and `.env.example` in the current directory. |
| `pain2prd doctor` | Preflight checks: config is valid, an LLM key is present, each configured source is reachable, and the CLI itself is up to date. Every failure includes the fix. |
| `pain2prd collect` | Scrape all configured sources into `.pain2prd/raw.jsonl`. One broken source never kills the run; its failure is reported with the fix while healthy sources proceed. |
| `pain2prd analyze` | Extract pain points and cluster them (needs `collect` to have run first). |
| `pain2prd prd [--cluster <id>]` | Generate the PRD for the top cluster, or a specific cluster id. |
| `pain2prd run` | `collect` + `analyze` + `prd` end to end. |

Global flag: `-c, --config <path>` (default `./pain2prd.config.yaml`).

A non-blocking npm update check runs at most once a day (cached under `.pain2prd/`).
Disable it with `PAIN2PRD_NO_UPDATE_CHECK=1`.
Scraper endpoints rot upstream, so this exists to make sure a fix reaches you instead of only being written down in a changelog nobody reads.

## Config reference

```yaml
topic: "note taking apps"
sources:
  hackernews: # free Algolia API, zero credentials - best first run
    queries: ["note taking"]
    limit: 100 # default 100, max 1000
  reddit: # public JSON endpoints; optional OAuth for reliability
    subreddits: [notetaking, productivity]
    queries: ["sync", "frustrating"] # optional, falls back to topic
    limit: 100
  discord: # needs a bot token invited to the server
    channels: ["123456789012345678"]
    limit: 500
llm:
  model: anthropic/claude-sonnet-5 # "provider/model" string
  providers: # optional: ANY OpenAI-compatible endpoint
    myprovider:
      baseURL: https://api.example.com/v1
      apiKeyEnv: MYPROVIDER_API_KEY
output:
  dir: ./prd
```

At least one source is required.
All limits and queries are optional; defaults are shown above.
A full commented example lives at [`examples/pain2prd.config.yaml`](examples/pain2prd.config.yaml).

## LLM providers: bring your own key, open to all

The model is a single `"provider/model"` string, resolved through three tiers in order.
Any provider works, not just the big names.

1. **Native AI SDK providers** - dedicated packages, generally the most stable integration.
2. **Built-in OpenAI-compatible registry** - any provider in the table below works out of the box.
3. **Custom endpoints** - add any OpenAI-compatible API under `llm.providers` in your config. A custom entry with the same name overrides a built-in one, so you can point `openrouter` at your own proxy if you want to.

| Provider | Tier | Env var | Notes |
| --- | --- | --- | --- |
| `anthropic` | native | `ANTHROPIC_API_KEY` | |
| `openai` | native | `OPENAI_API_KEY` | |
| `google` | native | `GOOGLE_GENERATIVE_AI_API_KEY` | |
| `openrouter` | built-in | `OPENROUTER_API_KEY` | |
| `deepseek` | built-in | `DEEPSEEK_API_KEY` | |
| `qwen` | built-in | `DASHSCOPE_API_KEY` | |
| `glm` | built-in | `ZHIPU_API_KEY` | |
| `groq` | built-in | `GROQ_API_KEY` | |
| `mistral` | built-in | `MISTRAL_API_KEY` | |
| `xai` | built-in | `XAI_API_KEY` | |
| `moonshot` | built-in | `MOONSHOT_API_KEY` | |
| `ollama` | built-in | none | local server at `http://localhost:11434/v1` |

Examples: `anthropic/claude-sonnet-5`, `openai/gpt-5.2`, `openrouter/qwen/qwen3-coder`, `deepseek/deepseek-chat`, `ollama/llama3.3`.

## Data source setup

| Source | Credentials | Setup |
| --- | --- | --- |
| Hacker News | none | Nothing to do. Uses the free Algolia search API. |
| Reddit | optional | Works unauthenticated at a low rate limit. For reliability, create a free "script" app at [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and set `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET`. |
| Discord | required | Create a bot at [discord.com/developers/applications](https://discord.com/developers/applications), invite it to your server with `View Channel` + `Read Message History` permissions, and set `DISCORD_BOT_TOKEN`. |

## Example output

An excerpt from a generated PRD (full example at [`examples/example-prd.md`](examples/example-prd.md)):

```markdown
# Cross-device note sync that does not lose data

> A note-taking app needs sync that indie users can trust with their only copy of an idea.

## Opportunity scorecard

| Metric | Score |
| --- | --- |
| Frequency (pain points in cluster) | 41 |
| Severity (avg, 1-5) | 4.2 |
| Hot | 4/5 |
| Useful | 5/5 |
| Complexity | 3/5 |
| Potential | 4/5 |

## Evidence from the community

> "I switched from my phone to my laptop mid-thought and half the bullet points
> from my draft were just gone. No warning, no conflict dialog, nothing."
> - [hackernews](https://news.ycombinator.com/item?id=39821044)
```

## Resilience

pain2prd scrapes public and semi-public endpoints that were not designed as stable APIs, so resilience is treated as a core feature rather than an afterthought.

- **`pain2prd doctor`** checks config validity, LLM key presence, and reachability of every configured source before you spend a real run on a broken setup. Every failure message includes the fix, not just the error.
- **Graceful degradation**: `pain2prd collect` never lets one broken source kill the whole run. If your Discord bot token expires, Hacker News and Reddit still collect normally, and the Discord failure is reported with its fix.
- **Schema-checked adapters**: every source adapter validates the shape of what it fetched. If an upstream API changes shape, you get "the `<source>` API may have changed, check for a pain2prd update" instead of a stack trace.
- **Update check**: a non-blocking check against the npm registry runs at most once a day and never blocks the pipeline, so you find out about scraper fixes without pain2prd nagging you mid-run.

## Library usage

```ts
import { loadConfig, resolveModel, runCollect, runAnalyze, runPrd } from "pain2prd";

const config = loadConfig("./pain2prd.config.yaml");
const model = resolveModel(config.llm);

await runCollect(config, ".pain2prd");
await runAnalyze(config, model, ".pain2prd");
const { path } = await runPrd(config, model, ".pain2prd");

console.log(`PRD written to ${path}`);
```

## Development

```bash
pnpm install
pnpm test        # vitest, fully offline (fetch mocks + AI SDK mock models)
pnpm lint         # biome check .
pnpm typecheck    # tsc --noEmit
pnpm build        # tsup
```

## License

MIT

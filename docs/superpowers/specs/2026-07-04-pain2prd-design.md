# pain2prd - design spec

Date: 2026-07-04
Status: approved pending user review

## Context

Indie hackers doing product discovery spend a lot of time manually reading Reddit threads, Discord servers, and Hacker News comments looking for recurring pain points worth building for.
That reading-and-synthesizing step is repetitive and mechanical: scrape a community, spot the same complaint repeated by different people, and turn the biggest complaint into something structured enough to plan against.
pain2prd automates that step end to end: it scrapes a topic across three communities, uses an LLM to extract and cluster pain points, and writes a PRD draft markdown file for the largest underlying problem it found.

## Decisions

- **Language and runtime**: TypeScript, ESM only, Node >= 20.12. Compiled with `tsup`, package manager `pnpm`.
- **Distribution**: a CLI (`pain2prd`) that is also a usable library (`import { loadConfig, resolveModel, runCollect, runAnalyze, runPrd } from "pain2prd"`), so the pipeline stages can be embedded in other tooling rather than only invoked as a subprocess.
- **Three sources, one interface**: Reddit, Discord, and Hacker News are each behind a common `CollectContext` / `RawDoc[]` adapter interface (`src/sources/types.ts`). Adding a fourth source means implementing one function, not touching the pipeline.
- **LLM-based clustering behind an interface**: pain-point extraction, clustering, and PRD synthesis are each one structured LLM call (`generateStructured` in `src/llm.ts`) validated against a zod schema. Clustering is LLM-based rather than embedding/similarity-based because the input volume per run is small (dozens to low hundreds of pain points) and the LLM can reason about "same underlying problem" in a way that is more legible to the user than a distance threshold would be.
- **Open-to-all BYOK provider design**: nobody should be locked out of using pain2prd because they don't hold a key for one specific vendor. The model is chosen with a single `"provider/model"` config string and resolved through three tiers, in order:
  1. **Native AI SDK providers** with dedicated packages: `anthropic`, `openai`, `google`.
  2. **Built-in OpenAI-compatible registry**: `openrouter`, `deepseek`, `qwen`, `glm`, `groq`, `mistral`, `xai`, `moonshot`, `ollama` (keyless, local).
  3. **Custom endpoints** declared under `llm.providers` in the user's own config, using the same OpenAI-compatible client. A custom entry overrides a built-in of the same name, so a user can point "openrouter" at a self-hosted proxy without forking the tool.
- **Resilience as a first-class feature, not an afterthought**:
  - `pain2prd doctor` runs preflight checks (config validity, LLM key presence, per-source reachability, version freshness) and every failure carries the concrete fix in its message rather than a raw stack trace.
  - `collectAll` (`src/sources/index.ts`) treats one broken source as a partial failure: it is recorded with an actionable error and the healthy sources still produce output. A dead Discord bot token never blocks Hacker News + Reddit from working.
  - Every adapter validates the shape of what it fetched with zod (`rawDocSchema` and friends). A shape mismatch produces "the `<source>` API may have changed, check for a pain2prd update" instead of a stack trace, because scraping unofficial/public endpoints means upstream shape drift is a "when", not an "if".
  - A non-blocking npm registry check (`src/update.ts`) runs at most once a day, cached under `.pain2prd/`, disableable via `PAIN2PRD_NO_UPDATE_CHECK=1`. It never throws and never blocks the pipeline; it exists because scraper fixes only help users who know to update.
- **Caching every stage**: each pipeline stage writes its output under `.pain2prd/` before the next stage runs, so a rerun after fixing a config value or hitting a transient LLM error never re-pays the cost of the stages that already succeeded.

## Architecture

### Pipeline stages and cache artifacts

```
collect  → .pain2prd/raw.jsonl          (source adapters, src/sources/*)
extract  → .pain2prd/painpoints.json    (LLM pain-point extraction, src/pipeline/extract.ts)
cluster  → .pain2prd/clusters.json      (LLM grouping, src/pipeline/cluster.ts)
prd      → ./prd/<slug>.md              (LLM synthesis + markdown render, src/pipeline/synthesize.ts + src/render/markdown.ts)
```

`extract` and `cluster` are exposed together as a single "analyze" stage from the CLI and library surface (`runAnalyze`), since clustering always needs pain points and both are cheap compared to `collect`.

Raw docs are stored as JSONL (one document per line) so they are easy to inspect, `grep`, or stream without parsing the whole file.
The later artifacts are stored as pretty-printed JSON arrays, validated against the same zod schemas on read as on write (`src/cache.ts`), so a corrupted or hand-edited cache file fails with a clear message ("delete `.pain2prd` and rerun") instead of a confusing downstream crash.

### src layout

```
src/
├── types.ts              # domain types: RawDoc, PainPoint, Cluster, OpportunityScore, Prd, etc.
├── config.ts             # YAML config loading + zod validation, .env loading
├── llm.ts                # three-tier provider resolution, generateStructured()
├── cache.ts              # read/write + schema validation for every stage artifact
├── doctor.ts             # preflight checks (config, LLM key, per-source reachability, version)
├── update.ts             # daily npm registry check, cached, never blocks the pipeline
├── sources/
│   ├── types.ts          # shared CollectContext interface
│   ├── hackernews.ts     # Algolia search API adapter, no auth
│   ├── reddit.ts         # public JSON endpoints, optional OAuth
│   ├── discord.ts        # bot token, REST API
│   └── index.ts          # collectAll(): fan out, per-source failure isolation
├── pipeline/
│   ├── extract.ts        # stage 2: LLM pain-point extraction from RawDoc[]
│   ├── cluster.ts        # stage 3: LLM grouping of PainPoint[] into Cluster[]
│   ├── synthesize.ts     # stage 4: LLM synthesis of a Cluster into a Prd
│   └── run.ts            # runCollect / runAnalyze / runPrd: orchestration + caching
└── render/
    └── markdown.ts        # Prd -> markdown, deterministic, no LLM involved
```

The CLI entry point wraps these same exported functions (`loadConfig`, `resolveModel`, `runCollect`, `runAnalyze`, `runPrd`, `runDoctor`) behind `commander` commands, so the library surface and the CLI behavior never diverge.

## Verification approach

- **Offline unit tests** (`vitest`, `test/`): every source adapter is tested against mocked `fetch` responses, including malformed-shape responses to exercise the "API may have changed" path. The LLM layer is tested against AI SDK mock models so `generateStructured`, clustering, and synthesis are verified without any network call or API key. Config, cache, doctor, and update-check logic each have dedicated offline suites. This is what `pnpm test` runs in CI on every push and PR.
- **Real end-to-end verification**: before release, run the actual CLI against Hacker News (which needs no credentials) plus any one real LLM provider key, on a real topic, and confirm the full `collect -> analyze -> prd` pipeline produces a sensible markdown file. This is the closest approximation to what a first-time user experiences on `pain2prd init` followed by `pain2prd run`, and is done manually rather than in CI since it costs real API calls and depends on live third-party endpoints.

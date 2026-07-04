export {
  CACHE_DIR,
  CacheError,
  readClusters,
  readPainPoints,
  readRawDocs,
} from "./cache";
export {
  ConfigError,
  DEFAULT_CONFIG_PATH,
  DEFAULT_MODEL,
  loadConfig,
  loadDotEnv,
  type Pain2PrdConfig,
  parseConfig,
} from "./config";
export { type DoctorCheck, runDoctor } from "./doctor";
export {
  COMPATIBLE_PROVIDERS,
  generateStructured,
  knownProviders,
  LlmError,
  type ResolvedModel,
  resolveModel,
} from "./llm";
export { clusterPainPoints } from "./pipeline/cluster";
export { extractPainPoints } from "./pipeline/extract";
export {
  type AnalyzeResult,
  type PrdResult,
  runAnalyze,
  runCollect,
  runPrd,
} from "./pipeline/run";
export { synthesizePrd } from "./pipeline/synthesize";
export { prdToMarkdown, type RenderMeta, slugify } from "./render/markdown";
export {
  type CollectFailure,
  type CollectResult,
  collectAll,
} from "./sources/index";
export { type CollectContext, SourceError } from "./sources/types";
export type {
  Cluster,
  Evidence,
  OpportunityScore,
  PainPoint,
  Prd,
  PrdFeature,
  RawDoc,
  SourceName,
} from "./types";

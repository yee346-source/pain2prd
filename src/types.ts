import { z } from "zod";

/** Where a document was scraped from. */
export const sourceNameSchema = z.enum(["reddit", "discord", "hackernews"]);
export type SourceName = z.infer<typeof sourceNameSchema>;

/** A single post, comment, or message scraped from a community. */
export const rawDocSchema = z.object({
  /** Stable unique id, `${source}:${nativeId}`. */
  id: z.string(),
  source: sourceNameSchema,
  /** Human-visitable permalink. */
  url: z.string(),
  title: z.string().optional(),
  body: z.string(),
  author: z.string(),
  /** ISO 8601 timestamp. */
  createdAt: z.string(),
  /** Upvotes / points / reactions where the source provides them. */
  score: z.number().optional(),
});
export type RawDoc = z.infer<typeof rawDocSchema>;

/** One extracted pain point, grounded in a specific document. */
export const painPointSchema = z.object({
  id: z.string(),
  /** One-sentence statement of the pain. */
  summary: z.string(),
  /** Verbatim quote from the source document. */
  quote: z.string(),
  /** 1 (mild annoyance) to 5 (blocking, would pay to solve). */
  severity: z.number(),
  /** RawDoc.id this pain point came from. */
  docId: z.string(),
  url: z.string(),
  source: sourceNameSchema,
  tags: z.array(z.string()),
});
export type PainPoint = z.infer<typeof painPointSchema>;

/** A group of pain points that describe the same underlying problem. */
export const clusterSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  painPointIds: z.array(z.string()),
});
export type Cluster = z.infer<typeof clusterSchema>;

/** Frequency/severity are computed from data; the rest are LLM-estimated 1-5 scores. */
export const opportunityScoreSchema = z.object({
  /** How many distinct pain points landed in this cluster. */
  frequency: z.number(),
  /** Average severity across the cluster's pain points. */
  severity: z.number(),
  hot: z.number(),
  useful: z.number(),
  complexity: z.number(),
  potential: z.number(),
});
export type OpportunityScore = z.infer<typeof opportunityScoreSchema>;

export const prdFeatureSchema = z.object({
  name: z.string(),
  description: z.string(),
  priority: z.enum(["must", "should", "could"]),
});
export type PrdFeature = z.infer<typeof prdFeatureSchema>;

export const evidenceSchema = z.object({
  quote: z.string(),
  url: z.string(),
  source: sourceNameSchema,
});
export type Evidence = z.infer<typeof evidenceSchema>;

/** The structured PRD draft produced from one cluster. */
export const prdSchema = z.object({
  title: z.string(),
  oneLiner: z.string(),
  problemStatement: z.string(),
  targetUser: z.string(),
  evidence: z.array(evidenceSchema),
  opportunity: opportunityScoreSchema,
  proposedSolution: z.string(),
  features: z.array(prdFeatureSchema),
  successMetrics: z.array(z.string()),
  risks: z.array(z.string()),
  openQuestions: z.array(z.string()),
});
export type Prd = z.infer<typeof prdSchema>;

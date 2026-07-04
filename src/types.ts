/** Where a document was scraped from. */
export type SourceName = "reddit" | "discord" | "hackernews";

/** A single post, comment, or message scraped from a community. */
export interface RawDoc {
  /** Stable unique id, `${source}:${nativeId}`. */
  id: string;
  source: SourceName;
  /** Human-visitable permalink. */
  url: string;
  title?: string;
  body: string;
  author: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** Upvotes / points / reactions where the source provides them. */
  score?: number;
}

/** One extracted pain point, grounded in a specific document. */
export interface PainPoint {
  id: string;
  /** One-sentence statement of the pain. */
  summary: string;
  /** Verbatim quote from the source document. */
  quote: string;
  /** 1 (mild annoyance) to 5 (blocking, would pay to solve). */
  severity: number;
  /** RawDoc.id this pain point came from. */
  docId: string;
  url: string;
  source: SourceName;
  tags: string[];
}

/** A group of pain points that describe the same underlying problem. */
export interface Cluster {
  id: string;
  title: string;
  description: string;
  painPointIds: string[];
}

/** Frequency/severity are computed from data; the rest are LLM-estimated 1-5 scores. */
export interface OpportunityScore {
  /** How many distinct pain points landed in this cluster. */
  frequency: number;
  /** Average severity across the cluster's pain points. */
  severity: number;
  hot: number;
  useful: number;
  complexity: number;
  potential: number;
}

export interface PrdFeature {
  name: string;
  description: string;
  priority: "must" | "should" | "could";
}

export interface Evidence {
  quote: string;
  url: string;
  source: SourceName;
}

/** The structured PRD draft produced from one cluster. */
export interface Prd {
  title: string;
  oneLiner: string;
  problemStatement: string;
  targetUser: string;
  evidence: Evidence[];
  opportunity: OpportunityScore;
  proposedSolution: string;
  features: PrdFeature[];
  successMetrics: string[];
  risks: string[];
  openQuestions: string[];
}

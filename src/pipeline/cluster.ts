import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../llm";
import type { Cluster, PainPoint } from "../types";

const clusteringSchema = z.object({
  clusters: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      painPointIds: z.array(z.string()),
    }),
  ),
});

export interface ClusterOptions {
  model: LanguageModel;
  topic: string;
}

const INSTRUCTIONS = [
  "You are a product researcher grouping extracted pain points into clusters.",
  "Each cluster is one underlying problem that could be addressed by one product or feature.",
  "Give every cluster a short punchy title and a one-paragraph description of the shared problem.",
  "Assign each pain point id to at most one cluster and only use ids from the list.",
  "Leave out pain points that fit nowhere; do not force them into clusters.",
  "Aim for 3 to 10 clusters unless the data clearly demands otherwise.",
].join(" ");

/**
 * Group pain points into problem clusters with a single LLM call.
 * Summaries are one-liners, so hundreds fit comfortably in one context window.
 * Sits behind this function's interface so an embeddings-based strategy can
 * replace it later without touching callers.
 */
export async function clusterPainPoints(
  painPoints: PainPoint[],
  options: ClusterOptions,
): Promise<Cluster[]> {
  if (painPoints.length === 0) {
    return [];
  }
  const { model, topic } = options;
  const known = new Set(painPoints.map((painPoint) => painPoint.id));
  const list = painPoints
    .map(
      (painPoint) =>
        `${painPoint.id} [severity ${painPoint.severity}]: ${painPoint.summary}`,
    )
    .join("\n");

  const result = await generateStructured({
    model,
    schema: clusteringSchema,
    instructions: INSTRUCTIONS,
    prompt: `Topic being researched: ${topic}\n\nPain points:\n${list}`,
  });

  return result.clusters
    .map((cluster) => ({
      ...cluster,
      painPointIds: cluster.painPointIds.filter((id) => known.has(id)),
    }))
    .filter((cluster) => cluster.painPointIds.length > 0)
    .sort((a, b) => b.painPointIds.length - a.painPointIds.length)
    .map((cluster, index) => ({
      id: `cl-${index + 1}`,
      title: cluster.title,
      description: cluster.description,
      painPointIds: cluster.painPointIds,
    }));
}

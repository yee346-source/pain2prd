import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../llm";
import type { Cluster, PainPoint, Prd } from "../types";

const score = z.number().min(1).max(5);

const prdLlmSchema = z.object({
  title: z.string(),
  oneLiner: z.string(),
  problemStatement: z.string(),
  targetUser: z.string(),
  proposedSolution: z.string(),
  features: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      priority: z.enum(["must", "should", "could"]),
    }),
  ),
  successMetrics: z.array(z.string()),
  risks: z.array(z.string()),
  openQuestions: z.array(z.string()),
  scores: z.object({
    hot: score,
    useful: score,
    complexity: score,
    potential: score,
  }),
});

export interface SynthesizeOptions {
  model: LanguageModel;
  topic: string;
}

const EVIDENCE_LIMIT = 8;

const INSTRUCTIONS = [
  "You are a product manager writing a PRD draft from community research.",
  "You get one problem cluster and the underlying pain points with verbatim quotes.",
  "Write a focused, opinionated PRD for a product (or feature) solving that cluster.",
  "Stay grounded in the evidence; do not invent needs nobody expressed.",
  "Also estimate four 1-5 scores: hot (how much buzz/urgency the space has),",
  "useful (how much value a solution delivers), complexity (how hard to build, 5 = hardest),",
  "and potential (business upside).",
].join(" ");

/** Turn one cluster plus its pain points into a structured PRD draft. */
export async function synthesizePrd(
  cluster: Cluster,
  painPoints: PainPoint[],
  options: SynthesizeOptions,
): Promise<Prd> {
  const { model, topic } = options;
  const members = painPoints.filter((painPoint) =>
    cluster.painPointIds.includes(painPoint.id),
  );
  const bySeverity = [...members].sort((a, b) => b.severity - a.severity);

  const severityAvg =
    members.length === 0
      ? 0
      : Math.round(
          (members.reduce((sum, painPoint) => sum + painPoint.severity, 0) /
            members.length) *
            10,
        ) / 10;

  const detail = bySeverity
    .map(
      (painPoint) =>
        `- ${painPoint.summary} [severity ${painPoint.severity}] "${painPoint.quote}" (${painPoint.url})`,
    )
    .join("\n");

  const result = await generateStructured({
    model,
    schema: prdLlmSchema,
    instructions: INSTRUCTIONS,
    prompt: [
      `Topic being researched: ${topic}`,
      `Cluster: ${cluster.title}`,
      `Cluster description: ${cluster.description}`,
      `Pain points (${members.length}):`,
      detail,
    ].join("\n\n"),
  });

  const { scores, ...sections } = result;
  return {
    ...sections,
    evidence: bySeverity.slice(0, EVIDENCE_LIMIT).map((painPoint) => ({
      quote: painPoint.quote,
      url: painPoint.url,
      source: painPoint.source,
    })),
    opportunity: {
      frequency: members.length,
      severity: severityAvg,
      ...scores,
    },
  };
}

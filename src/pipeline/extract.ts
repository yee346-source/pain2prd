import type { LanguageModel } from "ai";
import { z } from "zod";
import { generateStructured } from "../llm";
import type { PainPoint, RawDoc } from "../types";

const extractionSchema = z.object({
  painPoints: z.array(
    z.object({
      docId: z.string(),
      summary: z.string(),
      quote: z.string(),
      severity: z.number().min(1).max(5),
      tags: z.array(z.string()).default([]),
    }),
  ),
});

export interface ExtractOptions {
  model: LanguageModel;
  topic: string;
  batchSize?: number;
  onBatch?: (done: number, total: number) => void;
}

const MAX_BODY_CHARS = 1200;

function formatDoc(doc: RawDoc): string {
  const title = doc.title ? `title: ${doc.title}\n` : "";
  const body =
    doc.body.length > MAX_BODY_CHARS
      ? `${doc.body.slice(0, MAX_BODY_CHARS)}...`
      : doc.body;
  return `<doc id="${doc.id}">\n${title}${body}\n</doc>`;
}

const INSTRUCTIONS = [
  "You are a product researcher mining community discussions for pain points.",
  "Extract genuine pain points only: real problems, frustrations, unmet needs, or workarounds people complain about.",
  "Ignore praise, jokes, meta discussion, and vague grumbling with no concrete problem.",
  "For each pain point return the exact docId it came from, a one-sentence summary,",
  "a short verbatim quote from that document, a severity from 1 (mild annoyance)",
  "to 5 (blocking problem people would pay to solve), and a few lowercase topic tags.",
  "Return an empty list when a batch contains no genuine pain points.",
].join(" ");

/** Run LLM pain-point extraction over docs in batches. */
export async function extractPainPoints(
  docs: RawDoc[],
  options: ExtractOptions,
): Promise<PainPoint[]> {
  const { model, topic, batchSize = 15, onBatch } = options;
  const painPoints: PainPoint[] = [];
  const totalBatches = Math.ceil(docs.length / batchSize);

  for (let start = 0; start < docs.length; start += batchSize) {
    const batch = docs.slice(start, start + batchSize);
    const byId = new Map(batch.map((doc) => [doc.id, doc]));

    const result = await generateStructured({
      model,
      schema: extractionSchema,
      instructions: INSTRUCTIONS,
      prompt: `Topic being researched: ${topic}\n\nDocuments:\n\n${batch.map(formatDoc).join("\n\n")}`,
    });

    for (const extracted of result.painPoints) {
      const doc = byId.get(extracted.docId);
      if (!doc) {
        // The model referenced a document that is not in this batch. Drop it:
        // evidence links must always point at real scraped content.
        continue;
      }
      painPoints.push({
        id: `pp-${painPoints.length + 1}`,
        summary: extracted.summary,
        quote: extracted.quote,
        severity: extracted.severity,
        tags: extracted.tags,
        docId: doc.id,
        url: doc.url,
        source: doc.source,
      });
    }
    onBatch?.(Math.floor(start / batchSize) + 1, totalBatches);
  }
  return painPoints;
}

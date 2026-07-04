import { MockLanguageModelV4 } from "ai/test";

const mockUsage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/**
 * Mock language model that answers each call with the next canned object,
 * serialized as JSON text. Records the prompts it received.
 */
export function mockStructuredModel(responses: unknown[]): {
  model: MockLanguageModelV4;
  calls: unknown[][];
} {
  const calls: unknown[][] = [];
  let index = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      calls.push([options]);
      const response = responses[Math.min(index, responses.length - 1)];
      index += 1;
      return {
        content: [{ type: "text" as const, text: JSON.stringify(response) }],
        finishReason: { unified: "stop" as const, raw: undefined },
        usage: mockUsage,
        warnings: [],
      };
    },
  });
  return { model, calls };
}

/** Build a JSON Response for fetch mocks. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export interface RecordedRequest {
  url: string;
  init?: RequestInit | undefined;
}

/**
 * Fetch stub that routes by URL substring, recording every request.
 * Routes are checked in order; first match wins.
 */
export function fetchRouter(
  routes: Array<
    [match: string, respond: (url: string, init?: RequestInit) => Response]
  >,
): { fetchImpl: typeof fetch; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const fetchImpl = (async (
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ) => {
    const url = String(input);
    requests.push({ url, init });
    for (const [match, respond] of routes) {
      if (url.includes(match)) {
        return respond(url, init);
      }
    }
    throw new Error(`fetchRouter: no route for ${url}`);
  }) as typeof fetch;
  return { fetchImpl, requests };
}

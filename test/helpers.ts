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
  routes: Array<[match: string, respond: (url: string, init?: RequestInit) => Response]>,
): { fetchImpl: typeof fetch; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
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

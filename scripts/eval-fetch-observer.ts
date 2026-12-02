type Usage = Record<string, unknown> | undefined;
export interface FetchObservation {
  reserve(
    input: Parameters<typeof fetch>[0],
    init: RequestInit | undefined,
  ): number;
  settle(
    id: number,
    status: number,
    usage: Usage,
    observationError?: string,
  ): void;
  transportFailure(id: number, name: string): void;
}
function safeError(error: unknown): string {
  const name = error instanceof Error ? error.name : "unknown";
  return ["TypeError", "SyntaxError", "AbortError", "TimeoutError"].includes(
    name,
  )
    ? name
    : "observer_error";
}
async function usageFromClone(response: Response): Promise<Usage> {
  const reader = response.clone().body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 128000) {
        // Awaiting cancellation of one tee branch can wait for the unread original.
        void reader.cancel().catch(() => {});
        throw new Error("observer_body_limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  const usage = (data as Record<string, unknown>).usage;
  return usage && typeof usage === "object" && !Array.isArray(usage)
    ? (usage as Record<string, unknown>)
    : undefined;
}
/** Observation failures never replace the provider's actual HTTP response. */
export function observeFetch(
  fetcher: typeof fetch,
  observation: FetchObservation,
): typeof fetch {
  return async (input, init) => {
    const id = observation.reserve(input, init);
    let response: Response;
    try {
      response = await fetcher(input, init);
    } catch (error) {
      observation.transportFailure(id, safeError(error));
      throw error;
    }
    let usage: Usage, observationError: string | undefined;
    try {
      usage = await usageFromClone(response);
    } catch (error) {
      observationError = safeError(error);
    }
    observation.settle(id, response.status, usage, observationError);
    return response;
  };
}

import type {
  ProviderErrorCode,
  ProviderQuotaSnapshot,
  ProviderResult,
} from "../types.ts";

async function providerErrorCode(
  response: Response,
): Promise<ProviderErrorCode | undefined> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const timeout = setTimeout(() => {
    void reader.cancel().catch(() => undefined);
  }, 500);
  try {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > 8192) {
        void reader.cancel().catch(() => undefined);
        return;
      }
      chunks.push(next.value);
    }
    const error = object(
      object(JSON.parse(Buffer.concat(chunks).toString("utf8"))).error,
    );
    for (const allowed of [
      "json_validate_failed",
      "context_length_exceeded",
      "model_not_found",
      "model_decommissioned",
      "unsupported_parameter",
      "invalid_request_error",
    ] as const) {
      if (allowed === error.code || allowed === error.type) return allowed;
    }
  } catch {
    // Error messages and embedded generations never enter telemetry.
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

export function object(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  return {};
}
export function first(value: unknown) {
  return object(Array.isArray(value) ? value[0] : undefined);
}
export function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}
export function usage(input: unknown, output: unknown, reasoning: unknown) {
  const inputTokens = count(input);
  const outputTokens = count(output);
  const reasoningTokens = count(reasoning);
  return {
    ...(inputTokens !== undefined && { inputTokens }),
    ...(outputTokens !== undefined && { outputTokens }),
    ...(reasoningTokens !== undefined && { reasoningTokens }),
  };
}

function resetDelay(value: string | null): number {
  if (!value || !/^(?:\d+(?:\.\d+)?(?:ms|s|m|h|d))+$/u.test(value)) return 0;
  const units = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/gu)].reduce(
    (total, [, number, unit]) =>
      total + Number(number) * units[unit as keyof typeof units],
    0,
  );
}

function groqQuota(headers: Headers): ProviderQuotaSnapshot | undefined {
  const read = (kind: "requests" | "tokens", maxReset: number) => {
    const raw = headers.get("x-ratelimit-remaining-" + kind);
    const remaining =
      raw && /^\d+$/u.test(raw) ? count(Number(raw)) : undefined;
    const resetMs = Math.ceil(
      resetDelay(headers.get("x-ratelimit-reset-" + kind)),
    );
    return remaining !== undefined && resetMs > 0 && resetMs <= maxReset
      ? { remaining, resetMs }
      : undefined;
  };
  const requests = read("requests", 86_400_000);
  const tokens = read("tokens", 60_000);
  if (requests || tokens)
    return { ...(requests && { requests }), ...(tokens && { tokens }) };
}

export async function post(
  fetcher: typeof fetch,
  url: string,
  auth: Record<string, string>,
  body: object,
  signal: AbortSignal,
  parse: (payload: Record<string, unknown>) => ProviderResult,
): Promise<ProviderResult> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    });
  } catch {
    return {
      kind: "failure",
      reason: signal.aborted ? "cancelled" : "connection",
    };
  }
  const id = response.headers.get("x-request-id");
  const isGroq = new URL(url).hostname === "api.groq.com";
  const providerQuota = isGroq ? groqQuota(response.headers) : undefined;
  const metadata = {
    httpStatus: response.status,
    ...(id && { providerRequestId: id }),
    ...(providerQuota && { providerQuota }),
  };
  if (!response.ok || response.status !== 200) {
    const diagnostic =
      response.status === 400 && isGroq
        ? await providerErrorCode(response)
        : undefined;
    if (!response.bodyUsed) void response.body?.cancel().catch(() => undefined);
    const reason =
      response.status === 429
        ? "rate_limit"
        : response.status >= 500
          ? "unavailable"
          : "rejected";
    const retry = response.headers.get("retry-after");
    const after =
      retry && /^\d+$/u.test(retry)
        ? Number(retry) * 1000
        : retry
          ? Date.parse(retry) - Date.now()
          : 0;
    // Groq's request headers describe the daily window, and token headers the minute window.
    const groqReset = response.status === 429 && isGroq;
    const headers = response.headers;
    const ms = Math.ceil(
      Math.max(
        Number.isFinite(after) ? after : 0,
        groqReset && headers.get("x-ratelimit-remaining-requests") === "0"
          ? resetDelay(headers.get("x-ratelimit-reset-requests"))
          : 0,
        groqReset && headers.get("x-ratelimit-remaining-tokens") === "0"
          ? resetDelay(headers.get("x-ratelimit-reset-tokens"))
          : 0,
      ),
    );
    return {
      kind: "failure",
      reason,
      ...metadata,
      ...(diagnostic && { providerErrorCode: diagnostic }),
      ...(Number.isSafeInteger(ms) && ms > 0 && { retryAfterMs: ms }),
    };
  }
  const reader = response.body?.getReader();
  if (!reader)
    return { kind: "failure", reason: "invalid_schema", ...metadata };
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > 256_000) {
        void reader.cancel().catch(() => undefined);
        return { kind: "failure", reason: "invalid_schema", ...metadata };
      }
      chunks.push(next.value);
    }
  } catch {
    return {
      kind: "failure",
      reason: signal.aborted ? "cancelled" : "connection",
      ...metadata,
    };
  } finally {
    reader.releaseLock();
  }
  try {
    return {
      ...parse(object(JSON.parse(Buffer.concat(chunks).toString("utf8")))),
      ...metadata,
    };
  } catch {
    return { kind: "failure", reason: "invalid_schema", ...metadata };
  }
}

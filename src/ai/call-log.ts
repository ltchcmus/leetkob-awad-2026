import { usage } from "./providers/http.ts";
import type { CallLog, ModelProvider, ProviderResult } from "./types.ts";

export function callLog(
  correlationId: string,
  attempt: number,
  provider: ModelProvider,
  result: ProviderResult,
  latencyMs: number,
  verified: boolean,
  secrets: readonly string[],
): CallLog {
  const safe = (value: string) =>
    /^[a-z0-9._:/-]{1,180}$/iu.test(value) &&
    !secrets.some((secret) => secret && value.includes(secret)) &&
    !/^(?:AIza|gsk_|nvapi-|gh[pousr]_|sk-)/u.test(value);
  const id = result.providerRequestId;
  const responseId = result.providerResponseId;
  const { httpStatus, modelActual } = result;
  const tokens = usage(
    result.usage?.inputTokens,
    result.usage?.outputTokens,
    result.usage?.reasoningTokens,
  );
  const cached = result.usage?.cachedInputTokens;
  return {
    correlationId,
    attempt,
    provider: safe(provider.id) ? provider.id : "redacted",
    model: safe(provider.model) ? provider.model : "redacted",
    ...(modelActual && safe(modelActual) && { modelActual }),
    ...(httpStatus && { httpStatus }),
    ...(result.providerErrorCode && {
      providerErrorCode: result.providerErrorCode,
    }),
    ...(result.quotaLimit && { quotaLimit: result.quotaLimit }),
    ...(result.retryAfterMs !== undefined &&
      result.retryAfterMs > 0 &&
      Number.isSafeInteger(result.retryAfterMs) && {
        ...(result.kind === "failure" && result.reason === "quota"
          ? { quotaRetryAfterMs: result.retryAfterMs }
          : { providerRetryAfterMs: result.retryAfterMs }),
      }),
    ...(id && safe(id) && { providerRequestId: id }),
    ...(responseId && safe(responseId) && { providerResponseId: responseId }),
    ...(Object.keys(tokens).length && {
      usage: {
        ...tokens,
        ...(cached !== undefined &&
          Number.isSafeInteger(cached) &&
          cached >= 0 &&
          cached <= (tokens.inputTokens ?? -1) && {
            cachedInputTokens: cached,
          }),
      },
    }),
    ...(result.providerQuota && { providerQuota: result.providerQuota }),
    latencyMs: Math.round(latencyMs),
    outcome: result.kind === "success" ? "success" : result.reason,
    ...(verified
      ? { pricing: "verified_free", cost: { amount: 0, currency: "USD" } }
      : {
          pricing: provider.model === "fake-model" ? "synthetic" : "unverified",
        }),
  };
}

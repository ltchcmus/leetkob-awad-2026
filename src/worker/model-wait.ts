import type { CallLog } from "../ai/types.ts";
import type { CheckerOutput } from "./types.ts";

/** Defer only when replay cannot duplicate inference or replace a guard verdict. */
export function modelWaitPolicy(
  result: CheckerOutput,
  calls: readonly CallLog[],
  groqAccount?: string,
): CheckerOutput {
  const operational = result.evaluations.some(
    (row) =>
      row.source === "guardrail" &&
      row.verdict === "unsure" &&
      (row.reason === "quota" ||
        row.reason === "rate_limit" ||
        row.reason === "budget"),
  );
  if (!operational) return result;
  const last = calls.at(-1);
  const reason = last?.quotaLimit;
  const waiting = calls.flatMap((entry) => {
    if (entry.outcome === "quota" && !entry.dispatched)
      return entry.quotaRetryAfterMs === undefined
        ? []
        : [{ entry, delay: entry.quotaRetryAfterMs }];
    if (entry.outcome === "rate_limit" && entry.httpStatus === 429)
      return [{ entry, delay: entry.providerRetryAfterMs ?? 60_000 }];
    return [];
  })[0];
  const safe = calls.every(
    (entry) => !entry.dispatched || entry.httpStatus === 429,
  );
  return {
    ...result,
    ...(reason && { modelQuotaReason: reason }),
    ...(safe &&
      waiting !== undefined &&
      result.evaluations.every(
        (row) =>
          row.source === "hard-rule" ||
          (row.verdict === "unsure" &&
            (row.reason === "quota" || row.reason === "rate_limit")),
      ) && {
        modelRetryAfterMs: waiting.delay,
        ...(waiting.entry.provider === "groq" &&
          groqAccount && { groqQuotaAccount: groqAccount }),
      }),
  };
}

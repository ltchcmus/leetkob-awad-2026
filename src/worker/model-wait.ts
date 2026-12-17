import type { CallLog } from "../ai/types.ts";
import type { CheckerOutput } from "./types.ts";

/** Defer only when replay cannot duplicate inference or replace a guard verdict. */
export function modelWaitPolicy(
  result: CheckerOutput,
  calls: readonly CallLog[],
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
  const delay = calls
    .map((entry) => {
      if (entry.outcome === "quota" && !entry.dispatched)
        return entry.quotaRetryAfterMs;
      if (entry.outcome === "rate_limit" && entry.httpStatus === 429)
        return entry.providerRetryAfterMs ?? 60_000;
      return undefined;
    })
    .find((value) => value !== undefined);
  const safe = calls.every(
    (entry) => !entry.dispatched || entry.httpStatus === 429,
  );
  return {
    ...result,
    ...(reason && { modelQuotaReason: reason }),
    ...(safe &&
      delay !== undefined &&
      result.evaluations.every(
        (row) =>
          row.source === "hard-rule" ||
          (row.verdict === "unsure" &&
            (row.reason === "quota" || row.reason === "rate_limit")),
      ) && { modelRetryAfterMs: delay }),
  };
}

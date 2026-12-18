import type { CallLog } from "../ai/types.ts";

export const hostedEvalWindowMs = 55 * 60_000;

type AdmissionLog = Pick<
  CallLog,
  | "dispatched"
  | "outcome"
  | "quotaRetryAfterMs"
  | "providerRetryAfterMs"
  | "httpStatus"
>;

export async function evaluateWithQuotaWait<T>(
  evaluate: () => Promise<{ result: T; entries: readonly AdmissionLog[] }>,
  options: {
    now: () => number;
    deadline: number;
    wait: (ms: number) => Promise<void>;
    signal?: AbortSignal;
    retryExplicitRateLimit?: boolean;
  },
): Promise<T> {
  let evaluated = await evaluate();
  let retriedRateLimit = false;
  while (evaluated.entries.length && !options.signal?.aborted) {
    const [only] = evaluated.entries;
    // A definitive HTTP 429 can be retried once by an explicitly enabled
    // caller. Count both requests and keep the unknown usage charged.
    const providerDelay = only?.providerRetryAfterMs;
    const retryRateLimit =
      options.retryExplicitRateLimit &&
      !retriedRateLimit &&
      evaluated.entries.length === 1 &&
      only?.dispatched === true &&
      only.outcome === "rate_limit" &&
      only.httpStatus === 429 &&
      providerDelay !== undefined &&
      Number.isFinite(providerDelay) &&
      providerDelay > 0 &&
      providerDelay <= 60_000;
    const delays = evaluated.entries
      .filter(
        (entry) => entry.dispatched === false && entry.outcome === "quota",
      )
      .map((entry) => entry.quotaRetryAfterMs)
      .filter(
        (delay): delay is number =>
          delay !== undefined &&
          Number.isFinite(delay) &&
          delay > 0 &&
          delay <= 60_000,
      );
    if (
      !retryRateLimit &&
      (!delays.length ||
        evaluated.entries.some(
          (entry) => entry.dispatched !== false || entry.outcome !== "quota",
        ))
    )
      break;
    const waitMs =
      Math.ceil(
        retryRateLimit ? Math.max(30_000, providerDelay) : Math.min(...delays),
      ) + 100;
    if (options.now() + waitMs >= options.deadline) break;
    await options.wait(waitMs);
    if (retryRateLimit) retriedRateLimit = true;
    if (options.signal?.aborted) break;
    evaluated = await evaluate();
  }
  return evaluated.result;
}

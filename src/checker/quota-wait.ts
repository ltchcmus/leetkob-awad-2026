import type { CallLog } from "../ai/types.ts";

export const hostedEvalWindowMs = 55 * 60_000;

type AdmissionLog = Pick<
  CallLog,
  "dispatched" | "outcome" | "quotaRetryAfterMs"
>;

export async function evaluateWithQuotaWait<T>(
  evaluate: () => Promise<{ result: T; entries: readonly AdmissionLog[] }>,
  options: {
    now: () => number;
    deadline: number;
    wait: (ms: number) => Promise<void>;
    signal?: AbortSignal;
  },
): Promise<T> {
  let evaluated = await evaluate();
  // One serial provider session normally needs only one wait. A second covers clock drift.
  for (let retry = 0; retry < 2; retry++) {
    const [entry] = evaluated.entries;
    const delay = entry?.quotaRetryAfterMs;
    if (
      evaluated.entries.length !== 1 ||
      entry?.dispatched !== false ||
      entry.outcome !== "quota" ||
      delay === undefined ||
      !Number.isFinite(delay) ||
      delay <= 0 ||
      delay > 60_000
    )
      break;
    const waitMs = Math.ceil(delay) + 100;
    if (options.signal?.aborted || options.now() + waitMs >= options.deadline)
      break;
    await options.wait(waitMs);
    if (options.signal?.aborted) break;
    evaluated = await evaluate();
  }
  return evaluated.result;
}

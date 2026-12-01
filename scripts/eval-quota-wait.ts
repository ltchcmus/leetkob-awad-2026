import type { CallLog } from "../src/ai/types.ts";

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
  },
): Promise<T> {
  let evaluated = await evaluate();
  // One serial Groq session normally needs only one wait. A second covers clock drift.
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
    if (options.now() + waitMs >= options.deadline) break;
    await options.wait(waitMs);
    evaluated = await evaluate();
  }
  return evaluated.result;
}

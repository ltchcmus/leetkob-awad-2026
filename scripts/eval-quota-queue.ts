import { setTimeout as delay } from "node:timers/promises";
import type { RateLimiter } from "../src/ai/rate-limiter.ts";

export type EvalClock = {
  now: () => number;
  wait: (ms: number, signal: AbortSignal) => Promise<unknown>;
};
const realtime: EvalClock = {
  now: () => performance.now(),
  wait: (ms, signal) => delay(ms, undefined, { signal }),
};
export const maxProviderRetries = 6;

type Attempt =
  | { kind: "completed" }
  | { kind: "throttled"; retryAfterMs: number | undefined };

/**
 * Execute starts the handoff to the shared limiter synchronously before
 * returning its promise. No independent quota or hidden retry per task.
 */
export async function runEvalQuotaQueue<T extends { reservation: number }>(
  tasks: readonly T[],
  options: {
    limiter: RateLimiter;
    concurrency: number;
    deadline: number;
    retryBudget?: number;
    signal?: AbortSignal;
    clock?: EvalClock;
    execute: (task: T) => Promise<Attempt>;
  },
) {
  const clock = options.clock ?? realtime;
  const queue = tasks.map((task) => ({ task, retries: 0, bypasses: 0 }));
  const active = new Set<Promise<void>>();
  let stopped: Error | undefined;
  let cooldown = 0;
  let needsProbe = false;
  let probing = false;
  let retries = 0;
  let waitedMs = 0;
  let maxActive = 0;
  const start = (entry: (typeof queue)[number]) => {
    const isProbe = needsProbe;
    if (isProbe) {
      needsProbe = false;
      probing = true;
    }
    const work = options
      .execute(entry.task)
      .then((attempt) => {
        if (attempt.kind === "completed" || stopped) return;
        const wait = attempt.retryAfterMs;
        if (
          entry.retries ||
          retries >=
            Math.min(
              maxProviderRetries,
              options.retryBudget ?? maxProviderRetries,
            ) ||
          wait === undefined ||
          !Number.isFinite(wait) ||
          wait <= 0 ||
          wait > 60_000
        )
          throw new Error("Provider cooldown has no safe bounded retry");
        retries++;
        entry.retries++;
        // Preserve the router's half-open interval, even if other in-flight
        // successes reset its circuit before this carrier can retry.
        cooldown = Math.max(
          cooldown,
          clock.now() + Math.max(30_000, wait) + 100,
        );
        needsProbe = true;
        queue.unshift(entry);
      })
      .catch((error: unknown) => {
        stopped ??=
          error instanceof Error ? error : new Error("Eval dispatch failed");
      })
      .finally(() => {
        if (isProbe) probing = false;
        active.delete(work);
      });
    active.add(work);
    maxActive = Math.max(maxActive, active.size);
  };
  try {
    while (queue.length || active.size) {
      const now = clock.now();
      if (stopped || options.signal?.aborted || now >= options.deadline)
        throw stopped ?? new Error("Eval runner deadline reached");
      let next = Infinity;
      if (
        active.size < options.concurrency &&
        queue.length &&
        !probing &&
        (!needsProbe || !active.size)
      ) {
        if (now < cooldown) next = cooldown;
        else {
          // First fit uses spare tokens; after one minute's worth of
          // bypasses give the oldest request the next available window.
          const candidates = queue[0]!.bypasses >= 10 ? 1 : queue.length;
          for (let index = 0; index < candidates; index++) {
            const at = options.limiter.admissionAt(
              queue[index]!.task.reservation,
              now,
            );
            if (at <= now) {
              if (index) queue[0]!.bypasses++;
              start(queue.splice(index, 1)[0]!);
              next = now;
              break;
            }
            next = Math.min(next, at);
          }
        }
        if (next === now) continue;
      }
      if (!active.size && next >= options.deadline)
        throw new Error(
          "Shared quota cannot admit queued Eval work before its deadline",
        );
      const wake = new AbortController();
      const waitingForQuota =
        active.size < options.concurrency && queue.length > 0;
      const signal = options.signal
        ? AbortSignal.any([wake.signal, options.signal])
        : wake.signal;
      try {
        const tick =
          Number.isFinite(next) || options.signal
            ? [
                clock
                  .wait(
                    Math.max(
                      1,
                      Math.ceil(Math.min(next, options.deadline) - now),
                    ),
                    signal,
                  )
                  .catch((error: unknown) => {
                    if (!signal.aborted) throw error;
                  }),
              ]
            : [];
        await Promise.race([...active, ...tick]);
        if (waitingForQuota) waitedMs += Math.max(0, clock.now() - now);
      } finally {
        wake.abort();
      }
    }
  } finally {
    // Drain requests already sent. In particular, never restart a timed-out
    // run and silently duplicate a POST whose outcome is still unknown.
    await Promise.allSettled(active);
  }
  if (stopped) throw stopped;
  return { retries, waitedMs, maxActive };
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setImmediate as flush } from "node:timers/promises";
import { RateLimiter } from "../src/ai/rate-limiter.ts";
import { makePrompt } from "../src/ai/prompt.ts";
import type { CallLog } from "../src/ai/types.ts";
import { readDataset } from "../src/checker/cli.ts";
import { routeHardRules } from "../src/checker/hard-rules.ts";
import { runEvalQuotaQueue, type EvalClock } from "./eval-quota-queue.ts";
import { createEvalTokenReservation } from "./eval-token-reservation.ts";

type Work = {
  id: string;
  reservation: number;
  actual: number;
  latency: number;
  throttle?: number;
};

export function syntheticEvalWork(count: number): Work[] {
  return Array.from({ length: count }, (_, i) => ({
    id: String(i),
    reservation: 2900 + (i % 5) * 240,
    actual: 900 + (i % 7) * 170,
    latency: 500 + (i % 6) * 350,
  }));
}

export async function simulateEvalQuota(
  tasks: readonly Work[],
  concurrency: number,
) {
  let now = 0;
  const timers = new Map<symbol, { at: number; wake: () => void }>();
  const clock: EvalClock = {
    now: () => now,
    wait(ms, signal) {
      return new Promise<void>((done) => {
        const id = Symbol();
        const wake = () => {
          timers.delete(id);
          signal.removeEventListener("abort", wake);
          done();
        };
        timers.set(id, { at: now + ms, wake });
        signal.addEventListener("abort", wake, { once: true });
        if (signal.aborted) wake();
      });
    },
  };
  const limiter = new RateLimiter({
    concurrency,
    requestsPerMinute: 10,
    tokensPerMinute: 8000,
    requestsPerDay: 100,
    tokensPerDay: 200000,
  });
  const outcomes = new Map<string, string>();
  const dispatches: { id: string; at: number; charged: number }[] = [];
  let latencyMs = 0;
  let peakReserved = 0;
  let throttles = 0;
  let done = false;
  const run = runEvalQuotaQueue(tasks, {
    clock,
    limiter,
    concurrency,
    deadline: 55 * 60_000,
    async execute(task) {
      const reservation = limiter.reserve(task.reservation, now);
      if (!reservation) throw new Error("Scheduler exceeded a shared limit");
      const first = !dispatches.some((dispatch) => dispatch.id === task.id);
      const dispatch = { id: task.id, at: now, charged: task.reservation };
      dispatches.push(dispatch);
      const reserved = dispatches.filter((row) => row.at > now - 60_000);
      const total = reserved.reduce((sum, row) => sum + row.charged, 0);
      if (reserved.length > 10 || total > 8000)
        throw new Error("Simulation violated the provider window");
      peakReserved = Math.max(peakReserved, total);
      await clock.wait(task.latency, new AbortController().signal);
      latencyMs += task.latency;
      if (first && task.throttle !== undefined) {
        reservation();
        throttles++;
        return { kind: "throttled", retryAfterMs: task.throttle };
      }
      reservation(task.actual);
      dispatch.charged = task.actual;
      outcomes.set(task.id, task.id);
      return { kind: "completed" };
    },
  });
  const settled = run.finally(() => {
    done = true;
  });
  void settled.catch(() => undefined);
  while (!done) {
    await flush();
    if (done) break;
    const next = Math.min(...Array.from(timers.values(), (timer) => timer.at));
    if (!Number.isFinite(next))
      throw new Error("Virtual scheduler has no wakeup");
    now = next;
    for (const timer of timers.values()) if (timer.at === now) timer.wake();
  }
  const queue = await settled;
  const tokens = tasks.reduce((sum, task) => sum + task.actual, 0);
  return {
    concurrency,
    durationMs: now,
    actualPosts: dispatches.length,
    completed: outcomes.size,
    averageRpm: (dispatches.length * 60_000) / now,
    averageTpm: (tokens * 60_000) / now,
    tokens,
    latencyMs,
    peakReserved,
    throttles,
    reservationUtilization:
      tokens /
      dispatches.reduce(
        (sum, row) =>
          sum + tasks.find((task) => task.id === row.id)!.reservation,
        0,
      ),
    ...queue,
    dispatches,
    outcomes: tasks.map((task) => outcomes.get(task.id)),
  };
}

function replayWork(artifact: string): Work[] {
  const provenance = JSON.parse(
    readFileSync(join(artifact, "provenance.json"), "utf8"),
  ) as {
    datasets: string[];
  };
  const estimate = createEvalTokenReservation("openai/gpt-oss-20b");
  return provenance.datasets.flatMap((dataset, index) => {
    const calls = new Map<string, CallLog>();
    if (index < 3) {
      for (const line of readFileSync(
        join(artifact, String(index), "call-log.jsonl"),
        "utf8",
      )
        .trim()
        .split("\n")) {
        const entry = JSON.parse(line) as CallLog & { solution: string };
        if (entry.dispatched) calls.set(entry.solution, entry);
      }
    }
    return readDataset(dataset).flatMap((item) => {
      const semantic = new Set(
        routeHardRules(item)
          .filter((row) => row.kind === "semantic")
          .map((row) => row.constraintId),
      );
      if (!semantic.size) return [];
      const prepared = makePrompt(
        {
          ...item,
          constraints: item.constraints.filter((row) => semantic.has(row.id)),
        },
        [],
      );
      const call = calls.get(item.solution);
      if (
        !prepared ||
        !call?.usage?.inputTokens ||
        call.usage.outputTokens === undefined
      )
        throw new Error("Expected historical prompt and measured usage");
      const reservation = estimate({
        prompt: prepared.prompt,
        maxOutputTokens: 2048,
      });
      if (call.usage.inputTokens > reservation - 2048)
        throw new Error(
          "New input estimate failed the archived usage comparison",
        );
      return [
        {
          id: String(index) + "/" + item.solution,
          reservation,
          actual:
            call.usage.inputTokens +
            call.usage.outputTokens +
            (call.usage.reasoningTokens ?? 0),
          latency: Math.max(1, call.latencyMs),
        },
      ];
    });
  });
}

if (import.meta.main) {
  const artifact = process.argv[2];
  const replay = artifact ? replayWork(artifact) : [];
  for (const [workload, tasks] of [
    ["archived49", replay],
    ["synthetic80", syntheticEvalWork(80)],
  ] as const) {
    if (!tasks.length) continue;
    for (let concurrency = 1; concurrency <= 5; concurrency++) {
      const result = await simulateEvalQuota(tasks, concurrency);
      const { dispatches, outcomes, ...summary } = result;
      console.log(
        JSON.stringify({
          workload,
          ...summary,
          checks:
            dispatches.length === tasks.length &&
            outcomes.every((outcome, index) => outcome === tasks[index]?.id),
        }),
      );
    }
  }
}

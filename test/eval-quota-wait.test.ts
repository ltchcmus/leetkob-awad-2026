import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../src/ai/rate-limiter.ts";
import { FakeProvider } from "../src/ai/providers/fake.ts";
import { ModelRouter } from "../src/ai/router.ts";
import {
  evaluateWithQuotaWait,
  hostedEvalWindowMs,
} from "../src/checker/quota-wait.ts";
import type { CallLog } from "../src/ai/types.ts";

test("a durable denial never consumes local capacity or the dispatch budget", async () => {
  const quota = {
    requestsPerMinute: 1,
    requestsPerDay: 1,
    tokensPerMinute: 8000,
    concurrency: 1,
  };
  const denied = new FakeProvider("groq", quota, [
    { kind: "failure", reason: "quota" },
  ]);
  const success = {
    kind: "success" as const,
    text: '[{"constraintId":"C1","verdict":"pass","evidence":[]}]',
  };
  const fallback = new FakeProvider("gemini", quota, [success]);
  const log: CallLog[] = [];
  const router = new ModelRouter(
    [denied, fallback],
    {
      off: false,
      maxAttempts: 1,
      maxOutputTokens: 100,
      maxLabCalls: 3,
      maxLabTokens: 20000,
      timeoutMs: 1000,
    },
    (entry) => log.push(entry),
  );
  const input = {
    labId: "synthetic",
    statement: "Return zero.",
    source: "int main() { return 0; }",
    constraints: [{ id: "C1", text: "Return zero." }],
  };
  assert.equal((await router.evaluate(input))[0]?.verdict, "pass");
  assert.deepEqual(
    log.map(({ dispatched, attempt }) => [dispatched, attempt]),
    [
      [false, 1],
      [true, 1],
    ],
  );
  await router.evaluate(input);
  assert.equal(denied.calls.length, 2);
});

test("bounded 429 retry honors the breaker and never repeats another dispatched failure", async () => {
  const rejected = {
    dispatched: true,
    outcome: "rate_limit",
    httpStatus: 429,
    providerRetryAfterMs: 16_000,
  } as const;
  let now = 0;
  let calls = 0;
  const seen: number[] = [];
  await evaluateWithQuotaWait(
    async () => {
      calls++;
      return { result: "unsure", entries: [rejected] };
    },
    {
      now: () => now,
      deadline: 120_000,
      wait: async (ms) => {
        seen.push(ms);
        now += ms;
      },
      retryExplicitRateLimit: true,
    },
  );
  assert.equal(calls, 2);
  assert.deepEqual(seen, [30_100]);

  calls = 0;
  await evaluateWithQuotaWait(
    async () => {
      calls++;
      return {
        result: "unsure",
        entries: [{ ...rejected, providerRetryAfterMs: 65_000 }],
      };
    },
    {
      now: () => now,
      deadline: 120_000,
      wait: async () => assert.fail("Unexpected retry"),
      retryExplicitRateLimit: true,
    },
  );
  assert.equal(calls, 1);
});

test("minute quota releases only after enough requests or tokens age out", () => {
  const limiter = new RateLimiter({
    requestsPerMinute: 2,
    tokensPerMinute: 100,
    concurrency: 1,
  });
  limiter.reserve(40, 1000)?.();
  limiter.reserve(50, 2000)?.();
  assert.equal(limiter.minuteRetryDelay(45, 3000), 58_000);
  assert.equal(limiter.minuteRetryDelay(55, 3000), 59_000);
  assert.equal(limiter.minuteRetryDelay(101, 3000), undefined);
});

test("exhausted day budget and in-flight capacity do not offer a minute retry", () => {
  const limiter = new RateLimiter({
    requestsPerMinute: 1,
    requestsPerDay: 1,
    tokensPerMinute: 100,
    concurrency: 1,
  });
  const finish = limiter.reserve(20, 1000);
  assert.ok(finish);
  assert.equal(limiter.minuteRetryDelay(20, 1000), undefined);
  finish();
  assert.equal(limiter.minuteRetryDelay(20, 1000), undefined);
});

test("fake provider dispatches exactly once after waiting out a local quota denial", async (t) => {
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  const success = {
    kind: "success" as const,
    text: '[{"constraintId":"C1","verdict":"pass","evidence":[]}]',
  };
  const provider = new FakeProvider(
    "groq",
    { requestsPerMinute: 1, tokensPerMinute: 8000, concurrency: 1 },
    [success, success],
  );
  let entry: CallLog | undefined;
  const router = new ModelRouter(
    [provider],
    {
      off: false,
      maxAttempts: 1,
      maxOutputTokens: 100,
      maxLabCalls: 2,
      maxLabTokens: 20000,
      timeoutMs: 1000,
    },
    (record) => {
      entry = record;
    },
  );
  const input = {
    labId: "synthetic",
    statement: "Return zero.",
    source: "int main() { return 0; }",
    constraints: [{ id: "C1", text: "Return zero." }],
  };
  assert.equal((await router.evaluate(input))[0]?.verdict, "pass");
  const waits: number[] = [];
  const result = await evaluateWithQuotaWait(
    async () => {
      entry = undefined;
      const result = await router.evaluate(input);
      return { result, entries: entry ? [entry] : [] };
    },
    {
      deadline: 120_000,
      now: () => now,
      wait: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    },
  );
  assert.equal(result[0]?.verdict, "pass");
  assert.equal(provider.calls.length, 2);
  assert.equal(waits.length, 1);
  assert.ok(waits[0]! >= 60_000);
});

test("quota retry cannot repeat a dispatched call or exceed the runner deadline", async () => {
  const base = { outcome: "quota", quotaRetryAfterMs: 60_000 } as const;
  let waits = 0;
  let evaluations = 0;
  const options = {
    now: () => 0,
    deadline: 30_000,
    wait: async () => {
      waits++;
    },
  };
  for (const entry of [
    { ...base, dispatched: false },
    { ...base, dispatched: true },
  ]) {
    const result = await evaluateWithQuotaWait(
      async () => {
        evaluations++;
        return { result: "unsure", entries: [entry] };
      },
      entry.dispatched ? { ...options, deadline: 120_000 } : options,
    );
    assert.equal(result, "unsure");
  }
  assert.equal(evaluations, 2);
  assert.equal(waits, 0);
});

test("the hosted window admits a safe minute retry in the supplementary tail", async () => {
  let now = 37 * 60_000 + 9_000;
  let invocations = 0;
  const result = await evaluateWithQuotaWait(
    async () => {
      invocations++;
      return invocations === 1
        ? {
            result: "unsure",
            entries: [
              {
                dispatched: false,
                outcome: "quota",
                quotaRetryAfterMs: 55_708,
              },
            ],
          }
        : {
            result: "evaluated",
            entries: [{ dispatched: true, outcome: "success" }],
          };
    },
    {
      deadline: hostedEvalWindowMs,
      now: () => now,
      wait: async (ms) => {
        now += ms;
      },
    },
  );
  assert.equal(result, "evaluated");
  assert.equal(invocations, 2);
  assert.ok(now > 38 * 60_000);
});

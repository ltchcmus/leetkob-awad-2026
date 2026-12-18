import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter } from "../src/ai/rate-limiter.ts";
import { loadModelRouter } from "../src/ai/config.ts";
import { runEvalQuotaQueue } from "../scripts/eval-quota-queue.ts";
import {
  simulateEvalQuota,
  syntheticEvalWork,
} from "../scripts/eval-quota-simulation.ts";
import type { CallLog } from "../src/ai/types.ts";

const policy = {
  concurrency: 2,
  requestsPerMinute: 10,
  tokensPerMinute: 8000,
  requestsPerDay: 100,
  tokensPerDay: 200000,
};

test("a shared scheduler completes 80 tasks in input order under every tested concurrency cap", async () => {
  const tasks = syntheticEvalWork(80);
  for (let concurrency = 1; concurrency <= 5; concurrency++) {
    const result = await simulateEvalQuota(tasks, concurrency);
    assert.equal(result.completed, 80);
    assert.equal(result.actualPosts, 80);
    assert.ok(result.maxActive <= concurrency);
    assert.ok(result.peakReserved <= 8000);
    assert.deepEqual(
      result.outcomes,
      tasks.map(({ id }) => id),
    );
    if (concurrency > 1) assert.ok(result.maxActive > 1);
  }
});

test("a confirmed 429 stops new dispatch until cooldown and replays only that request once", async () => {
  const tasks = syntheticEvalWork(4);
  tasks[0]!.throttle = 31_000;
  const result = await simulateEvalQuota(tasks, 2);
  const first = result.dispatches.filter(({ id }) => id === "0");
  assert.equal(first.length, 2);
  assert.equal(result.throttles, 1);
  assert.equal(result.retries, 1);
  assert.equal(result.actualPosts, 5);
  assert.ok(first[1]!.at >= first[0]!.at + tasks[0]!.latency + 31_000);
  assert.ok(result.dispatches.slice(2).every(({ at }) => at >= 31_500));
  assert.ok(
    result.dispatches
      .slice(3)
      .every(({ at }) => at >= first[1]!.at + tasks[0]!.latency),
    "a shared half-open circuit gets one probe before others can dispatch",
  );
});

test("later out-of-order rate headers can tighten but cannot free capacity early", () => {
  const limiter = new RateLimiter(policy);
  const close = limiter.reserve(2000, 1)!;
  const inFlight = limiter.reserve(2000, 2)!;
  close(1000);
  limiter.observeProvider({ tokens: { remaining: 2500, resetMs: 4000 } }, 200);
  inFlight(500);
  limiter.observeProvider({ tokens: { remaining: 5000, resetMs: 3500 } }, 400);
  assert.equal(limiter.reserve(501, 401), undefined);
  assert.equal(limiter.admissionAt(501, 401), 4300);
  assert.ok(limiter.reserve(501, 4300));
});

test("shared router counts confirmed cached input only after a real receipt", async (t) => {
  t.mock.method(performance, "now", () => 1000);
  const events: CallLog[] = [];
  const limiter = new RateLimiter(policy);
  const router = loadModelRouter(
    {
      MODEL_OFF: "0",
      LLM_PRIMARY: "groq",
      LLM_ALLOW_PAID: "false",
      LLM_LAB_BUDGET_USD: "0",
      LLM_MAX_ATTEMPTS: "1",
      LLM_LAB_MAX_CALLS: "5",
      LLM_LAB_MAX_TOKENS: "30000",
      GROQ_API_KEY: "synthetic",
      GROQ_MODEL: "openai/gpt-oss-20b",
      GROQ_FREE_VERIFIED_MODEL: "openai/gpt-oss-20b",
      GROQ_RPM: "10",
      GROQ_RPD: "100",
      GROQ_TPM: "8000",
      GROQ_TPD: "200000",
      GROQ_CONCURRENCY: "2",
    },
    {
      admission: () => ({ limiter, estimate: () => 6000 }),
      write: (entry) => events.push(entry),
      fetch: async () =>
        Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content:
                  '{"results":[{"constraintId":"C","verdict":"pass","evidence":[]}]}',
              },
            },
          ],
          usage: {
            prompt_tokens: 2400,
            completion_tokens: 200,
            prompt_tokens_details: { cached_tokens: 900 },
          },
        }),
    },
  );
  const input = {
    labId: "fixture",
    statement: "Return a value",
    source: "int f() { return 0; }",
    constraints: [{ id: "C", text: "Use a constant." }],
  };
  assert.equal((await router.evaluate(input))[0]?.verdict, "pass");
  assert.equal(events[0]?.usage?.inputTokens, 2400);
  assert.equal(events[0]?.usage?.cachedInputTokens, 900);
  assert.ok(limiter.reserve(6300, 1000));
});

test("ambiguous transport is not replayed and does not refund an unknown reservation", async () => {
  const limiter = new RateLimiter({
    ...policy,
    concurrency: 1,
    requestsPerDay: 1,
  });
  const posted: number[] = [];
  await assert.rejects(
    runEvalQuotaQueue(
      [
        { id: 1, reservation: 6200 },
        { id: 2, reservation: 6200 },
      ],
      {
        concurrency: 1,
        limiter,
        deadline: 100000,
        async execute(task) {
          const release = limiter.reserve(task.reservation, performance.now());
          assert.ok(release);
          posted.push(task.id);
          release();
          throw new Error("ambiguous transport");
        },
      },
    ),
    /ambiguous transport/,
  );
  assert.deepEqual(posted, [1]);
  assert.equal(limiter.admissionAt(6200, performance.now() + 61_000), Infinity);
});

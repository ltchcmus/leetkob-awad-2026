import assert from "node:assert/strict";
import { test } from "node:test";
import { ModelRouter } from "../src/ai/router.ts";
import { FakeProvider } from "../src/ai/providers/fake.ts";
import { groq } from "../src/ai/providers/groq.ts";
import { nvidia } from "../src/ai/providers/nvidia.ts";
import { RESULT_ARRAY_INSTRUCTION } from "../src/ai/prompt.ts";
import { loadModelRouter } from "../src/ai/config.ts";
import { checkSubmission } from "../src/checker/orchestrator.ts";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import {
  withDurableQuota,
  persistModelOutcome,
} from "../src/worker/ledger-provider.ts";
import { workflowFixture } from "./helpers/workflow.ts";
import type { CallLog, ProviderResult } from "../src/ai/types.ts";

const quota = { requestsPerMinute: 20, tokensPerMinute: 20000, concurrency: 1 };
const opts = {
  off: false,
  timeoutMs: 300,
  maxAttempts: 3,
  maxOutputTokens: 1024,
  maxLabCalls: 3,
  maxLabTokens: 20000,
};
const input = {
  labId: "1",
  statement: "Use the specified result.",
  source: "int f(){return 1;}\n",
  constraints: [{ id: "C", text: "The function must return 2." }],
};
const valid = [
  {
    constraintId: "C",
    verdict: "violation",
    evidence: [{ line: 1, text: "int f(){return 1;}" }],
  },
];
const ok = { kind: "success", text: JSON.stringify(valid) } as const;
const unavailable = { kind: "failure", reason: "unavailable" } as const;
const throttled = {
  kind: "failure",
  reason: "rate_limit",
  httpStatus: 429,
} as const;

test("NVIDIA completion token total includes reasoning tokens only once", async () => {
  const provider = nvidia("selected-fixture", "synthetic", quota, async () =>
    Response.json({
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify(valid) } },
      ],
      usage: {
        prompt_tokens: 353,
        completion_tokens: 304,
        total_tokens: 657,
        completion_tokens_details: { reasoning_tokens: 270 },
      },
    }),
  );
  const result = await provider.generate(
    { prompt: "fixture", maxOutputTokens: 1024 },
    new AbortController().signal,
  );
  assert.deepEqual(result.usage, {
    inputTokens: 353,
    outputTokens: 34,
    reasoningTokens: 270,
  });
});

for (const [name, chain, expected, verdict] of [
  ["primary success", [ok, ok, ok], ["gemini"], "violation"],
  ["429 fallback", [throttled, ok, ok], ["gemini", "groq"], "violation"],
  [
    "unavailable fallback",
    [unavailable, ok, ok],
    ["gemini", "groq"],
    "violation",
  ],
  [
    "third provider",
    [unavailable, unavailable, ok],
    ["gemini", "groq", "nvidia"],
    "violation",
  ],
  [
    "all unavailable",
    [unavailable, unavailable, unavailable],
    ["gemini", "groq", "nvidia"],
    "unsure",
  ],
  [
    "incorrect evidence",
    [
      {
        kind: "success",
        text: JSON.stringify([
          { ...valid[0], evidence: [{ line: 1, text: "wrong" }] },
        ]),
      },
      ok,
      ok,
    ],
    ["gemini"],
    "unsure",
  ],
] as const) {
  test("three-provider routing: " + name, async () => {
    const logs: CallLog[] = [];
    const slots = ["gemini", "groq", "nvidia"].map(
      (id, i) => new FakeProvider(id, quota, [chain[i]!]),
    );
    const router = new ModelRouter(slots, opts, (entry) => logs.push(entry));
    assert.equal((await router.evaluate(input))[0]?.verdict, verdict);
    assert.deepEqual(
      logs.map((entry) => entry.provider),
      expected,
    );
    assert.equal(new Set(logs.map((entry) => entry.correlationId)).size, 1);
  });
}

test("exhausted budget, global deadline, hard rules and MODEL_OFF prevent further dispatch", async () => {
  const primary = new FakeProvider("gemini", quota, [unavailable]);
  const fallback = new FakeProvider("groq", quota, [ok]);
  const third = new FakeProvider("nvidia", quota, [ok]);
  const chain = [primary, fallback, third];
  const capped = new ModelRouter(chain, { ...opts, maxLabCalls: 1 });
  assert.equal((await capped.evaluate(input))[0]?.reason, "budget");
  assert.equal((await capped.evaluate(input))[0]?.reason, "budget");
  assert.equal(primary.calls.length, 1);
  primary.steps.push(() => new Promise(() => {}));
  const short = new ModelRouter(chain, { ...opts, timeoutMs: 20 });
  assert.equal((await short.evaluate(input))[0]?.reason, "timeout");
  assert.equal(primary.calls[1]?.signal.aborted, true);
  assert.equal(
    (await new ModelRouter(chain, { ...opts, off: true }).evaluate(input))[0]
      ?.reason,
    "model_off",
  );
  const hard = await checkSubmission(
    {
      ...input,
      solution: "synthetic/solution",
      constraints: [{ id: "C", text: "Do not call `f`.", deductionTenths: 10 }],
    },
    short,
  );
  assert.equal(hard.evaluations[0]?.source, "hard-rule");
  assert.deepEqual(
    chain.map((p) => p.calls.length),
    [2, 0, 0],
  );
});

test("Groq transport enforces strict JSON, counts reasoning once and separates provider IDs", async () => {
  const fakeFetch: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer synthetic",
    );
    const body = JSON.parse(String(init?.body));
    assert.equal(body.max_completion_tokens, 1024);
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.temperature, 0);
    assert.equal(body.stream, false);
    assert.equal(body.tools, undefined);
    assert.match(body.messages[1].content, /single key "results"/u);
    assert.ok(!body.messages[1].content.includes(RESULT_ARRAY_INSTRUCTION));
    return Response.json(
      {
        id: "response-fixture",
        model: "actual-fixture",
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify({ results: valid }) },
          },
        ],
        usage: {
          prompt_tokens: 12,
          completion_tokens: 8,
          completion_tokens_details: { reasoning_tokens: 3 },
        },
      },
      { headers: { "x-request-id": "request-fixture" } },
    );
  };
  const result = await groq(
    "openai/gpt-oss-120b",
    "synthetic",
    quota,
    fakeFetch,
  ).generate(
    { prompt: RESULT_ARRAY_INSTRUCTION + " fixture", maxOutputTokens: 1024 },
    new AbortController().signal,
  );
  assert.deepEqual(result, {
    ...ok,
    httpStatus: 200,
    providerRequestId: "request-fixture",
    providerResponseId: "response-fixture",
    modelActual: "actual-fixture",
    usage: { inputTokens: 12, outputTokens: 5, reasoningTokens: 3 },
  });
});

test("configuration preserves order, marks only eligible models and suppresses Groq secrets", async () => {
  const env: Record<string, string> = {
    MODEL_OFF: "0",
    LLM_PRIMARY: "gemini",
    LLM_FALLBACK: "groq",
    LLM_FALLBACK_2: "nvidia",
    LLM_ALLOW_PAID: "false",
    LLM_LAB_BUDGET_USD: "0",
    LLM_LAB_MAX_CALLS: "3",
    LLM_LAB_MAX_TOKENS: "20000",
  };
  const names = ["gemini", "groq", "nvidia"];
  const models = ["primary", "openai/gpt-oss-120b", "third"];
  for (const [i, id] of names.entries()) {
    const p = id.toUpperCase();
    Object.assign(env, {
      [p + "_MODEL"]: models[i],
      [p + "_FREE_VERIFIED_MODEL"]: models[i],
      [p + "_API_KEY"]: id + "-secret-fixture",
      [p + "_RPM"]: "10",
      [p + "_RPD"]: "10",
      [p + "_TPM"]: "20000",
      [p + "_CONCURRENCY"]: "1",
    });
  }
  const loaded: string[] = [];
  const router = loadModelRouter(env, {
    wrapProvider(p) {
      loaded.push(p.id);
      return p;
    },
    fetch: async () => {
      throw new Error("Unexpected network");
    },
  });
  assert.deepEqual(loaded, names);
  assert.equal(
    (await router.evaluate({ ...input, source: "groq-secret-fixture" }))[0]
      ?.reason,
    "unsafe_input",
  );
});

test("durable Gemini uncertainty permits only Groq, preserving charged usage and blocking duplicate dispatch", async (t) => {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 30000 })!;
  const ledger = new DurableLedger(repo.db);
  for (const provider of ["gemini", "groq"])
    ledger.configure({
      labId,
      provider,
      maxCalls: 2,
      maxTokens: 20000,
      maxCostMicrousd: 0,
      requestsPerMinute: 20,
      requestsPerDay: 20,
      tokensPerMinute: 20000,
      concurrency: 1,
      verifiedFree: true,
    });
  const first = ledger.reserveAttempt({
    labId,
    provider: "gemini",
    attemptId: "retained",
    reservedTokens: 3818,
    now,
  });
  assert.ok(first.allowed);
  ledger.settleAttempt({
    reservationId: first.reservationId,
    outcome: "uncertain",
  });
  const success: ProviderResult = {
    ...ok,
    usage: { inputTokens: 12, outputTokens: 5, reasoningTokens: 3 },
  };
  const gemini = new FakeProvider("gemini", quota, [ok]);
  const groq = new FakeProvider("groq", quota, [success]);
  const logs: CallLog[] = [];
  const context = { databasePath: path, labId, attemptId: claim.attemptId };
  const router = new ModelRouter(
    [gemini, groq].map((p) => withDurableQuota(p, context)),
    { ...opts, maxLabCalls: 1 },
    (log) => {
      logs.push(log);
      persistModelOutcome(path, claim.attemptId, log);
    },
  );
  assert.equal((await router.evaluate(input))[0]?.verdict, "violation");
  assert.deepEqual(
    logs.map((l) => [l.provider, l.outcome, l.dispatched]),
    [
      ["gemini", "quota", false],
      ["groq", "success", true],
    ],
  );
  assert.equal(gemini.calls.length, 0);
  assert.equal(groq.calls.length, 1);
  assert.deepEqual(
    repo.db
      .prepare(
        "SELECT provider,state,usage_tokens FROM quota_reservations ORDER BY provider",
      )
      .all()
      .map((row) => [row.provider, row.state, row.usage_tokens]),
    [
      ["gemini", "uncertain", null],
      ["groq", "settled", 20],
    ],
  );
  assert.equal((await router.evaluate(input))[0]?.reason, "budget");
  assert.equal(groq.calls.length, 1);
});

test("terminal Groq HTTP rejection frees only execution while uncertain usage remains charged", async (t) => {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 30000 })!;
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "groq",
    maxCalls: 2,
    maxTokens: 400,
    maxCostMicrousd: 0,
    requestsPerMinute: 20,
    requestsPerDay: 20,
    tokensPerMinute: 20000,
    concurrency: 1,
    verifiedFree: true,
  });
  const provider = new FakeProvider("groq", quota, [
    { kind: "failure", reason: "rejected", httpStatus: 400 },
  ]);
  const wrapped = withDurableQuota(provider, {
    databasePath: path,
    labId,
    attemptId: claim.attemptId,
  });
  const result = await wrapped.generate(
    { prompt: "x", maxOutputTokens: 235 },
    new AbortController().signal,
  );
  assert.equal(result.httpStatus, 400);
  const next = (reservedTokens: number) =>
    ledger.reserveAttempt({
      labId,
      provider: "groq",
      attemptId: "next",
      reservedTokens,
      now: Date.now(),
    });
  assert.deepEqual(next(100), { allowed: false, reason: "provider_quota" });
  persistModelOutcome(path, claim.attemptId, {
    correlationId: "fixture",
    attempt: 1,
    provider: "groq",
    model: "fake-model",
    httpStatus: 400,
    latencyMs: 1,
    outcome: "rejected",
    pricing: "synthetic",
  });
  assert.deepEqual(next(101), { allowed: false, reason: "lab_budget" });
  assert.ok(next(100).allowed);
  const retained = repo.db
    .prepare(
      "SELECT state,usage_tokens,reserved_tokens FROM quota_reservations WHERE attempt_id=?",
    )
    .get(claim.attemptId);
  assert.deepEqual(
    [retained?.state, retained?.usage_tokens, retained?.reserved_tokens],
    ["uncertain", null, 300],
  );
});

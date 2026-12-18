import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseEnv } from "node:util";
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

test("Qwen sends its supported thinking settings and Groq errors redact provider text", async () => {
  let request: Record<string, unknown> = {};
  const provider = groq(
    "qwen/qwen3.8-27b",
    "synthetic",
    quota,
    async (_url, init) => {
      request = JSON.parse(String(init?.body));
      return Response.json(
        {
          error: {
            code: "json_validate_failed",
            type: "invalid_request_error",
            message: "private source",
            failed_generation: "private output",
          },
        },
        { status: 400, headers: { "x-request-id": "req-fixture" } },
      );
    },
  );
  const events: CallLog[] = [];
  const router = new ModelRouter([provider], opts, (entry) =>
    events.push(entry),
  );
  assert.equal((await router.evaluate(input))[0]?.reason, "rejected");
  assert.equal(request.reasoning_effort, "low");
  assert.equal(request.reasoning_format, "parsed");
  assert.equal(
    (request.response_format as { json_schema: { strict: boolean } })
      .json_schema.strict,
    true,
  );
  assert.equal(events[0]?.providerErrorCode, "json_validate_failed");
  assert.equal(events[0]?.providerRequestId, "req-fixture");
  assert.doesNotMatch(JSON.stringify(events), /private source|private output/);
});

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
  ["primary success", [ok, ok, ok], ["groq"], "violation"],
  ["429 fallback", [throttled, ok, ok], ["groq", "gemini"], "violation"],
  [
    "unavailable fallback",
    [unavailable, ok, ok],
    ["groq", "gemini"],
    "violation",
  ],
  [
    "third provider",
    [unavailable, unavailable, ok],
    ["groq", "gemini", "nvidia"],
    "violation",
  ],
  [
    "all unavailable",
    [unavailable, unavailable, unavailable],
    ["groq", "gemini", "nvidia"],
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
    ["groq"],
    "unsure",
  ],
  [
    "invalid schema",
    [{ kind: "success", text: "{}" }, ok, ok],
    ["groq"],
    "unsure",
  ],
] as const) {
  test("three-provider routing: " + name, async () => {
    const logs: CallLog[] = [];
    const slots = ["groq", "gemini", "nvidia"].map(
      (id, i) => new FakeProvider(id, quota, [chain[i]!]),
    );
    const router = new ModelRouter(slots, opts, (entry) => logs.push(entry));
    assert.equal((await router.evaluate(input))[0]?.verdict, verdict);
    assert.deepEqual(
      logs.map((entry) => entry.provider),
      expected,
    );
    assert.deepEqual(
      slots.filter((slot) => slot.calls.length).map((slot) => slot.id),
      expected,
    );
    assert.equal(new Set(logs.map((entry) => entry.correlationId)).size, 1);
  });
}

test("exhausted budget, global deadline, hard rules and MODEL_OFF prevent further dispatch", async () => {
  const primary = new FakeProvider("groq", quota, [unavailable]);
  const fallback = new FakeProvider("gemini", quota, [ok]);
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

test("both default templates configure Groq before Gemini and NVIDIA without enabling live calls", async () => {
  const defaults = parseEnv(readFileSync(".env.example", "utf8"));
  const workerDefaults = parseEnv(
    readFileSync("deploy/worker.env.example", "utf8"),
  );
  const settings = ["LLM_PRIMARY", "LLM_FALLBACK", "LLM_FALLBACK_2"] as const;
  const names = ["groq", "gemini", "nvidia"];
  assert.deepEqual(
    settings.map((key) => defaults[key]),
    names,
  );
  assert.deepEqual(
    settings.map((key) => workerDefaults[key]),
    names,
  );
  assert.equal(defaults.MODEL_OFF, "1");
  assert.equal(workerDefaults.MODEL_OFF, "1");
  const env: Record<string, string> = {
    ...defaults,
    MODEL_OFF: "0",
    LLM_LAB_MAX_CALLS: "3",
    LLM_LAB_MAX_TOKENS: "20000",
  };
  for (const id of names) {
    const p = id.toUpperCase();
    Object.assign(env, {
      [p + "_FREE_VERIFIED_MODEL"]: defaults[p + "_MODEL"],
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

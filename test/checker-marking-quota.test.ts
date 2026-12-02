import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { pathToFileURL } from "node:url";

const probe = [
  'import assert from "node:assert/strict";',
  'import { appendFileSync } from "node:fs";',
  'import { syncBuiltinESMExports } from "node:module";',
  'import timers from "node:timers/promises";',
  "let now = 1000;",
  "let elapsed = 0;",
  "let deadlineOffset = 0;",
  "Date.now = () => now;",
  'Object.defineProperty(performance, "now", { value: () => elapsed + deadlineOffset });',
  'const write = (entry) => appendFileSync(process.env.TEST_TIMING_LOG, JSON.stringify(entry) + "\\n");',
  'timers.setTimeout = async (ms) => { elapsed += ms; now += process.env.TEST_WALL_SHIFT === "1" ? ms - 15000 : ms; write({ wait: ms }); };',
  "syncBuiltinESMExports();",
  "const originalTimeout = AbortSignal.timeout;",
  "AbortSignal.timeout = (ms) => {",
  '  if (process.env.TEST_DEADLINE === "1") return AbortSignal.abort();',
  '  if (process.env.TEST_SHORT_WINDOW === "1" && ms === 28 * 60_000) deadlineOffset = ms - 30_000;',
  "  return originalTimeout(ms);",
  "};",
  "globalThis.fetch = async (url) => {",
  '  assert.equal(String(url), "https://api.groq.com/openai/v1/chat/completions");',
  "  write({ dispatch: 1000 + elapsed });",
  '  if (process.env.TEST_WALL_FORWARD === "1") now += 120_000;',
  '  if (process.env.TEST_UPSTREAM_429 === "1")',
  '    return new Response("{}", { status: 429, headers: { "retry-after": "45" } });',
  '  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ results: [{ constraintId: "S1", verdict: "pass", evidence: [] }] }) } }], usage: { prompt_tokens: 200, completion_tokens: 10 } });',
  "};",
].join("\n");

function evaluate(t: TestContext, overrides: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "leetkob-marking-timing-"));
  const data = join(root, "dataset");
  const solutions = join(data, "solutions");
  mkdirSync(solutions, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(data, "statement.md"), "Compute the total.");
  writeFileSync(
    join(data, "constraints.json"),
    JSON.stringify([
      { id: "H1", text: "Do not call `std::sort`.", deductionTenths: 5 },
      { id: "S1", text: "Return the sum of the values.", deductionTenths: 10 },
    ]),
  );
  for (const name of ["first", "second"])
    writeFileSync(
      join(solutions, name + ".cpp"),
      "int add(int a, int b) { return a + b; }\n",
    );
  const preload = join(root, "probe.mjs");
  const output = join(root, "predictions.jsonl");
  const trace = join(root, "calls.jsonl");
  writeFileSync(preload, probe);
  writeFileSync(trace, "");
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !/^(GROQ_|GEMINI_|NVIDIA_|LLM_|MODEL_OFF|NODE_OPTIONS|LEETKOB_QUOTA_WAIT)/.test(
          key,
        ),
    ),
  );
  const child = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(preload).href,
      "src/checker/cli.ts",
      "--data",
      data,
      "--predictions",
      output,
    ],
    {
      env: {
        ...inherited,
        TEST_TIMING_LOG: trace,
        MODEL_OFF: "0",
        LEETKOB_QUOTA_WAIT: "1",
        LLM_PRIMARY: "groq",
        LLM_ALLOW_PAID: "false",
        LLM_LAB_BUDGET_USD: "0",
        LLM_LAB_MAX_CALLS: "5",
        LLM_LAB_MAX_TOKENS: "100000",
        GROQ_API_KEY: "local-test-key",
        GROQ_MODEL: "openai/gpt-oss-120b",
        GROQ_FREE_VERIFIED_MODEL: "openai/gpt-oss-120b",
        GROQ_RPM: "1",
        GROQ_RPD: "20",
        GROQ_TPM: "30000",
        GROQ_TPD: "60000",
        GROQ_CONCURRENCY: "1",
        ...overrides,
      },
      encoding: "utf8",
      timeout: 5000,
    },
  );
  assert.equal(child.status, 0, child.error?.message ?? child.stderr);
  const rows = readFileSync(output, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as { constraint: string; verdict: string });
  const calls = readFileSync(trace, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { dispatch?: number; wait?: number });
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.filter((row) => row.constraint === "H1").map((row) => row.verdict),
    ["pass", "pass"],
  );
  return {
    calls,
    semantic: rows
      .filter((row) => row.constraint === "S1")
      .map((row) => row.verdict),
  };
}

test("marking CLI waits for a local minute window and dispatches each submission once", (t) => {
  assert.deepEqual(evaluate(t), {
    calls: [{ dispatch: 1000 }, { wait: 60100 }, { dispatch: 61100 }],
    semantic: ["pass", "pass"],
  });
});

test("marking CLI's quota window stays stable when the wall clock moves backwards", (t) => {
  assert.deepEqual(evaluate(t, { TEST_WALL_SHIFT: "1" }), {
    calls: [{ dispatch: 1000 }, { wait: 60100 }, { dispatch: 61100 }],
    semantic: ["pass", "pass"],
  });
});

test("marking CLI does not dispatch early if the wall clock jumps forwards", (t) => {
  assert.deepEqual(evaluate(t, { TEST_WALL_FORWARD: "1" }), {
    calls: [{ dispatch: 1000 }, { wait: 60100 }, { dispatch: 61100 }],
    semantic: ["pass", "pass"],
  });
});

test("marking CLI respects a daily cap without waiting or dispatching a second time", (t) => {
  assert.deepEqual(evaluate(t, { GROQ_RPD: "1" }), {
    calls: [{ dispatch: 1000 }],
    semantic: ["pass", "unsure"],
  });
});

test("marking CLI keeps every row and the hard rules when the model run deadline expires", (t) => {
  assert.deepEqual(evaluate(t, { TEST_DEADLINE: "1" }), {
    calls: [],
    semantic: ["unsure", "unsure"],
  });
});

test("marking CLI does not replay a call that received an upstream throttle", (t) => {
  assert.deepEqual(evaluate(t, { TEST_UPSTREAM_429: "1" }), {
    calls: [{ dispatch: 1000 }],
    semantic: ["unsure", "unsure"],
  });
});

test("marking CLI writes remaining predictions when there is too little time to wait", (t) => {
  assert.deepEqual(evaluate(t, { TEST_SHORT_WINDOW: "1" }), {
    calls: [{ dispatch: 1000 }],
    semantic: ["pass", "unsure"],
  });
});

test("without marking quota wait the ordinary CLI still returns a quota denial immediately", (t) => {
  assert.deepEqual(evaluate(t, { LEETKOB_QUOTA_WAIT: "0" }), {
    calls: [{ dispatch: 1000 }],
    semantic: ["pass", "unsure"],
  });
});

test("the Docker marking entrypoint enables the wait and defaults to model off", () => {
  const recipe = readFileSync("Dockerfile.checker", "utf8");
  assert.match(recipe, /^ENV LEETKOB_QUOTA_WAIT=1$/mu);
  assert.match(recipe, /^ENV MODEL_OFF=1$/mu);
});

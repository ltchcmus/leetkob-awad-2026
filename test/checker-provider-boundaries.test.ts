import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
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
import type { CallLog } from "../src/ai/types.ts";

const apiKey = "cli-synthetic-provider-secret";
const model = "openai/gpt-oss-120b";
const profile: Record<string, string> = {
  MODEL_OFF: "0",
  LLM_PRIMARY: "groq",
  LLM_ALLOW_PAID: "false",
  LLM_LAB_BUDGET_USD: "0",
  LLM_LAB_MAX_CALLS: "4",
  LLM_LAB_MAX_TOKENS: "100000",
  LLM_MAX_ATTEMPTS: "1",
  LLM_TIMEOUT_MS: "1000",
  GROQ_API_KEY: apiKey,
  GROQ_MODEL: model,
  GROQ_FREE_VERIFIED_MODEL: model,
  GROQ_RPM: "10",
  GROQ_RPD: "20",
  GROQ_TPM: "30000",
  GROQ_TPD: "60000",
  GROQ_CONCURRENCY: "1",
};
const preload = new URL("./fixtures/cli-fake-transport.ts", import.meta.url)
  .href;
type Prediction = {
  solution: string;
  constraint: string;
  verdict: string;
  evidence: unknown[];
};
type CapturedRequest = { url: string; prompt: string };

function fixture(t: TestContext, sourceCount = 1) {
  const root = mkdtempSync(join(tmpdir(), "leetkob-cli-provider-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const inputs = join(root, "inputs");
  const solutions = join(inputs, "solutions");
  mkdirSync(solutions, { recursive: true });
  writeFileSync(join(inputs, "statement.md"), "Return the sum.\n");
  writeFileSync(
    join(inputs, "constraints.json"),
    JSON.stringify([
      { id: "H1", text: "Do not call `std::sort`.", deductionTenths: 13 },
      { id: "S1", text: "Return the sum of the values.", deductionTenths: 19 },
    ]),
  );
  for (let i = 0; i < sourceCount; i++)
    writeFileSync(
      join(solutions, `private-submission-id-${i}.cpp`),
      "// private comment sentinel\nint sum(int a,int b) { return a+b; }\n",
    );
  const sent = join(root, "mock-log.jsonl");
  const out = join(root, "scored.jsonl");
  const run = (mode = "ok", options: Record<string, string> = {}) => {
    const safe = Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !/^(LLM_|GROQ_|GEMINI_|NVIDIA_|MODEL_OFF)/.test(k),
      ),
    );
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        "src/checker/cli.ts",
        "--data",
        inputs,
        "--predictions",
        out,
      ],
      {
        env: {
          ...safe,
          ...profile,
          ...options,
          CLI_FAKE_MODE: mode,
          CLI_FAKE_LOG: sent,
        },
        encoding: "utf8",
        timeout: 5000,
      },
    );
    const rows = existsSync(out)
      ? readFileSync(out, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as Prediction)
      : [];
    const requests = existsSync(sent)
      ? readFileSync(sent, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as CapturedRequest)
      : [];
    const logs = result.stderr
      .split(/\r?\n/)
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line) as CallLog);
    return {
      status: result.status,
      rows,
      requests,
      logs,
      stderr: result.stderr,
    };
  };
  return { run, inputs, solutions };
}

test("model-on CLI dispatches only the semantic pair and keeps provider request provenance", (t) => {
  const f = fixture(t);
  const r = f.run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.requests.length, 1);
  assert.deepEqual(
    r.rows.map((c) => [c.constraint, c.verdict]),
    [
      ["H1", "pass"],
      ["S1", "pass"],
    ],
  );
  assert.ok(r.requests[0]!.prompt.includes('"id":"S1"'));
  assert.ok(!r.requests[0]!.prompt.includes('"id":"H1"'));
  assert.deepEqual(
    r.logs.map((entry) => entry.providerRequestId),
    ["request-fixture"],
  );
});

test("semantic CLI prompt omits identifiers, labels, comments and deduction values", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.inputs, "labels.jsonl"),
    "private gold-standard sentinel",
  );
  const r = f.run();
  assert.equal(r.status, 0);
  assert.equal(r.requests.length, 1);
  assert.doesNotMatch(
    r.requests[0]!.prompt,
    /private-submission-id|private gold-standard|private comment sentinel|deductionTenths|cli-synthetic-provider-secret/,
  );
  assert.doesNotMatch(r.stderr, /cli-synthetic-provider-secret/);
});

test("a known configured credential in a synthetic submission blocks model dispatch", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.solutions, "private-submission-id-0.cpp"),
    `const char* marker = "${apiKey}";\n`,
  );
  const r = f.run();
  assert.equal(r.status, 0);
  assert.equal(r.requests.length, 0);
  assert.equal(r.rows.find((c) => c.constraint === "S1")?.verdict, "unsure");
  assert.doesNotMatch(r.stderr, /cli-synthetic-provider-secret/);
});

const outcomes = [
  ["transport", "connection"],
  ["rate", "rate_limit"],
  ["unavailable", "unavailable"],
  ["timeout", "timeout"],
  ["wrong-evidence", "invalid_evidence"],
  ["unknown-id", "invalid_schema"],
  ["duplicate-id", "invalid_schema"],
  ["deduction", "invalid_schema"],
  ["malformed", "invalid_schema"],
  ["broken-json", "invalid_schema"],
  ["markdown-result", "invalid_schema"],
  ["prose-result", "invalid_schema"],
  ["omitted-constraint", "invalid_schema"],
  ["wrong-evidence-shape", "invalid_schema"],
  ["unexpected-verdict-field", "invalid_schema"],
  ["refusal", "refusal"],
  ["unsupported-verdict", "invalid_schema"],
  ["no-violation-evidence", "invalid_evidence"],
  ["bad-line-type", "invalid_schema"],
  ["comment-evidence", "invalid_evidence"],
  ["real-line-wrong-number", "invalid_evidence"],
] as const;

for (const [mode, reason] of outcomes) {
  test(`CLI preserves a complete pair set when the fake model returns ${mode}`, (t) => {
    const r = fixture(t).run(
      mode,
      mode === "timeout" ? { LLM_TIMEOUT_MS: "50" } : {},
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      r.rows.map((row) => [row.constraint, row.verdict]),
      [
        ["H1", "pass"],
        ["S1", "unsure"],
      ],
    );
    assert.equal(r.requests.length, 1);
    assert.equal(r.logs[0]?.outcome, reason);
  });
}

test("model-on CLI retains exact original evidence with CRLF source", (t) => {
  const f = fixture(t);
  const line = "int sum(int a,int b) { return a+b; }";
  writeFileSync(
    join(f.solutions, "private-submission-id-0.cpp"),
    "// header\r\n" + line + "\r\n",
  );
  const r = f.run("exact-evidence");
  assert.equal(r.status, 0);
  assert.deepEqual(r.rows.find((row) => row.constraint === "S1")?.evidence, [
    { line: 2, text: line },
  ]);
});

test("model-on CLI drops provider response metadata matching configured secrets", (t) => {
  const r = fixture(t).run("untrusted-request-id");
  assert.equal(r.status, 0);
  assert.equal(r.logs[0]?.providerRequestId, undefined);
  assert.doesNotMatch(r.stderr, /cli-synthetic-provider-secret/);
});

test("model-on CLI rejects a nonapproved Groq endpoint before it contacts the transport", (t) => {
  const r = fixture(t).run("ok", {
    GROQ_BASE_URL: "https://invalid.example.test",
  });
  assert.equal(r.status, 2);
  assert.equal(r.requests.length, 0);
  assert.deepEqual(r.rows, []);
});

test("model-on CLI refuses an unverified model profile", (t) => {
  const r = fixture(t).run("ok", {
    GROQ_FREE_VERIFIED_MODEL: "different-fixture-model",
  });
  assert.equal(r.status, 2);
  assert.equal(r.requests.length, 0);
});

test("model-off CLI completes with a usable provider configured and zero transport calls", (t) => {
  const r = fixture(t).run("ok", { MODEL_OFF: "1" });
  assert.equal(r.status, 0);
  assert.deepEqual(
    r.rows.map((c) => c.verdict),
    ["pass", "unsure"],
  );
  assert.equal(r.requests.length, 0);
});

test("CLI reserves the per-lab request allowance across submissions", (t) => {
  const r = fixture(t, 2).run("ok", { LLM_LAB_MAX_CALLS: "1" });
  assert.equal(r.status, 0);
  assert.equal(r.requests.length, 1);
  assert.deepEqual(
    r.logs.map((c) => c.outcome),
    ["success", "budget"],
  );
  assert.equal(r.rows.length, 4);
});

test("CLI blocks an oversized request before transport under the lab token allowance", (t) => {
  const r = fixture(t).run("ok", { LLM_LAB_MAX_TOKENS: "1" });
  assert.equal(r.status, 0);
  assert.equal(r.requests.length, 0);
  assert.equal(r.logs[0]?.outcome, "budget");
});

for (const [field, cap] of [
  ["GROQ_RPM", "1"],
  ["GROQ_RPD", "1"],
  ["GROQ_TPM", "1"],
  ["GROQ_TPD", "1"],
] as const) {
  test(`CLI enforces the fake provider's ${field} bound`, (t) => {
    const requestLimit = field.endsWith("RPM") || field.endsWith("RPD");
    const r = fixture(t, requestLimit ? 2 : 1).run("ok", { [field]: cap });
    assert.equal(r.status, 0);
    assert.equal(r.requests.length, requestLimit ? 1 : 0);
    assert.equal(r.logs.at(-1)?.outcome, "quota");
    assert.equal(r.rows.at(-1)?.verdict, "unsure");
  });
}

for (const [label, options] of [
  ["a missing key", { GROQ_API_KEY: "" }],
  ["a paid profile", { LLM_ALLOW_PAID: "true" }],
  ["a nonzero monetary budget", { LLM_LAB_BUDGET_USD: "0.01" }],
  ["no concurrency allowance", { GROQ_CONCURRENCY: "0" }],
  ["a repeated provider", { LLM_FALLBACK: "groq" }],
  [
    "an unsupported model",
    {
      GROQ_MODEL: "fixture-unknown-model",
      GROQ_FREE_VERIFIED_MODEL: "fixture-unknown-model",
    },
  ],
  ["a timeout longer than the model deadline", { LLM_TIMEOUT_MS: "30001" }],
] as const) {
  test(`model-on CLI refuses ${label} before any provider call`, (t) => {
    const result = fixture(t).run("ok", options);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /configured free provider and explicit quotas/);
    assert.deepEqual(result.requests, []);
    assert.deepEqual(result.rows, []);
  });
}

test("single-provider CLI makes only one dispatch during an outage even with fallback attempts allowed", (t) => {
  const result = fixture(t).run("unavailable", { LLM_MAX_ATTEMPTS: "3" });
  assert.equal(result.status, 0);
  assert.deepEqual(
    result.requests.map((item) => new URL(item.url).hostname),
    ["api.groq.com"],
  );
  assert.equal(
    result.rows.find((item) => item.constraint === "S1")?.verdict,
    "unsure",
  );
});

test("CLI preserves multiple original evidence lines and their indentation", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.solutions, "private-submission-id-0.cpp"),
    "int result = 0;\nint total() {\n  return result;\n}\n",
  );
  const result = f.run("multi-evidence");
  assert.equal(result.status, 0);
  assert.deepEqual(
    result.rows.find((item) => item.constraint === "S1"),
    {
      solution: "private-submission-id-0",
      constraint: "S1",
      verdict: "violation",
      evidence: [
        { line: 1, text: "int result = 0;" },
        { line: 3, text: "  return result;" },
      ],
    },
  );
});

test("CLI protects an existing hard-rule violation from an unrelated model verdict", (t) => {
  const f = fixture(t);
  const call = "  std::sort(a, b);";
  writeFileSync(
    join(f.solutions, "private-submission-id-0.cpp"),
    "void run() {\n" + call + "\n}\n",
  );
  const result = f.run("hard-rule-override");
  assert.equal(result.status, 0);
  assert.deepEqual(
    result.rows.map(({ constraint, verdict, evidence }) => ({
      constraint,
      verdict,
      evidence,
    })),
    [
      {
        constraint: "H1",
        verdict: "violation",
        evidence: [{ line: 2, text: call }],
      },
      { constraint: "S1", verdict: "unsure", evidence: [] },
    ],
  );
});

test("CLI strips email identities from statement and retains source line positions", (t) => {
  const f = fixture(t);
  const address = "student.fixture@example.test";
  writeFileSync(
    join(f.inputs, "statement.md"),
    "Author " + address + "\nReturn the sum.",
  );
  writeFileSync(
    join(f.solutions, "private-submission-id-0.cpp"),
    `const char* note = "${address}";\nint sum(int a,int b) { return a+b; }\n`,
  );
  const result = f.run("exact-evidence");
  assert.equal(result.status, 0);
  assert.equal(result.requests.length, 1);
  assert.ok(!result.requests[0]!.prompt.includes(address));
  assert.deepEqual(
    result.rows.find((row) => row.constraint === "S1")?.evidence,
    [{ line: 2, text: "int sum(int a,int b) { return a+b; }" }],
  );
});

test("CLI blocks configured credentials in semantic constraints before model dispatch", (t) => {
  const f = fixture(t);
  writeFileSync(
    join(f.inputs, "constraints.json"),
    JSON.stringify([
      {
        id: "S1",
        text: "Return the sum of the values. " + apiKey,
        deductionTenths: 5,
      },
    ]),
  );
  const result = f.run();
  assert.equal(result.status, 0);
  assert.deepEqual(result.requests, []);
  assert.equal(result.rows[0]?.verdict, "unsure");
  assert.ok(!result.stderr.includes(apiKey));
});

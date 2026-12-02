import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { validateInputs } from "../../src/sandbox/validation.ts";
import type {
  PhaseLimits,
  SandboxContext,
  SandboxPolicy,
  SandboxRequest,
} from "../../src/sandbox/contract.ts";

const mib = 1024 * 1024;
const context = (): SandboxContext => ({
  runId: randomUUID(),
  signal: new AbortController().signal,
});
const source = (text: string) => ({
  text,
  sha256: createHash("sha256").update(text).digest("hex"),
});
const example: SandboxRequest = {
  submissionId: "fixture",
  source: source("int main() {}"),
  tests: [{ id: "case1", input: "", expectedOutput: "" }],
};
const phase = {
  cpuTimeMs: 1000,
  wallTimeMs: 2000,
  memoryBytes: 64 * mib,
  pids: 16,
  outputBytes: 1024,
};
const policy: SandboxPolicy = {
  version: "fixture",
  image: `judge@sha256:${"a".repeat(64)}`,
  compilerProfile: "cpp17-o2",
  cpuQuota: 1,
  compile: phase,
  run: phase,
  workBytes: 4 * mib,
};

function request(change: Partial<SandboxRequest> = {}) {
  return validateInputs({ ...example, ...change }, policy, context());
}

function trusted(change: Partial<SandboxPolicy>) {
  return validateInputs(example, { ...policy, ...change }, context());
}

test("admission needs a nonblank correlation ID", () => {
  assert.throws(() => request({ submissionId: " " }), /invalid_request/);
});

test("trusted image configuration rejects a coerced array digest", () => {
  assert.throws(
    () => trusted({ image: [policy.image] as unknown as string }),
    /invalid_policy/,
  );
});

test("cleanup correlation IDs must be strings before Docker is contacted", () => {
  const ctx = context();
  assert.throws(
    () =>
      validateInputs(example, policy, {
        ...ctx,
        runId: [ctx.runId] as unknown as string,
      }),
    /invalid_request/,
  );
});

test("admission checks source size in UTF-8 bytes and accepts the documented limit", () => {
  const text = "é".repeat(mib / 2);
  assert.equal(request({ source: source(text) }).request.source.text, text);
  assert.throws(
    () => request({ source: source(text + "é") }),
    /invalid_request/,
  );
});

test("admission rejects lone Unicode surrogates in submitted source", () => {
  assert.throws(() => request({ source: source("\uD800") }), /invalid_request/);
});

test("admission caps submission ID bytes independently of source bytes", () => {
  assert.equal(
    request({ submissionId: "é".repeat(64) }).request.submissionId.length,
    64,
  );
  assert.throws(
    () => request({ submissionId: "é".repeat(65) }),
    /invalid_request/,
  );
});

test("admission requires at least one test case", () => {
  assert.throws(() => request({ tests: [] }), /invalid_request/);
});

test("admission accepts 100 cases and rejects the 101st", () => {
  const tests = Array.from({ length: 101 }, (_, index) => ({
    id: `case${index}`,
    input: "",
    expectedOutput: "",
  }));
  assert.equal(
    request({ tests: tests.slice(0, 100) }).request.tests.length,
    100,
  );
  assert.throws(() => request({ tests }), /invalid_request/);
});

test("admission requires individual test identifiers for result matching", () => {
  assert.throws(
    () => request({ tests: [{ id: "", input: "", expectedOutput: "" }] }),
    /invalid_request/,
  );
});

test("admission applies a combined input and expected-output budget across cases", () => {
  const block = "a".repeat(2 * mib);
  const tests = [
    { id: "a", input: block, expectedOutput: "" },
    { id: "b", input: "", expectedOutput: block },
  ];
  assert.equal(request({ tests }).request.tests.length, 2);
  assert.throws(
    () =>
      request({
        tests: [...tests, { id: "c", input: "a", expectedOutput: "" }],
      }),
    /invalid_request/,
  );
});

test("admission rejects non-text test input", () => {
  assert.throws(
    () =>
      request({
        tests: [
          { id: "case1", input: 5 as unknown as string, expectedOutput: "" },
        ],
      }),
    /invalid_request/,
  );
});

test("admission rejects a non-text expected output rather than coercing it", () => {
  assert.throws(
    () =>
      request({
        tests: [
          { id: "case1", input: "", expectedOutput: null as unknown as string },
        ],
      }),
    /invalid_request/,
  );
});

test("admission rejects unrecognized keys in a test snapshot", () => {
  const row = {
    id: "case1",
    input: "",
    expectedOutput: "",
    alternateResult: "unused",
  };
  assert.throws(() => request({ tests: [row] }), /invalid_request/);
});

test("admission does not accept compiler settings in a source snapshot", () => {
  const payload = { ...example.source, standard: "custom" };
  assert.throws(() => request({ source: payload }), /invalid_request/);
});

test("trusted policy accepts only the configured compiler profile", () => {
  assert.throws(
    () =>
      trusted({ compilerProfile: "cpp20" as SandboxPolicy["compilerProfile"] }),
    /invalid_policy/,
  );
});

test("trusted policy requires an explicit policy version", () => {
  assert.throws(() => trusted({ version: "" }), /invalid_policy/);
});

test("trusted policy bounds scratch allocation in both directions", () => {
  assert.equal(trusted({ workBytes: mib }).policy.workBytes, mib);
  assert.equal(trusted({ workBytes: 64 * mib }).policy.workBytes, 64 * mib);
  assert.throws(() => trusted({ workBytes: mib - 1 }), /invalid_policy/);
  assert.throws(() => trusted({ workBytes: 64 * mib + 1 }), /invalid_policy/);
});

test("trusted policy rejects unattested isolation overrides", () => {
  const changed = { ...policy, extraConfig: {} };
  assert.throws(
    () => validateInputs(example, changed, context()),
    /invalid_policy/,
  );
});

test("trusted CPU quota accepts the endpoint and rejects disabled or nonfinite quotas", () => {
  assert.equal(trusted({ cpuQuota: 2 }).policy.cpuQuota, 2);
  for (const cpuQuota of [0, Infinity, 2.1])
    assert.throws(() => trusted({ cpuQuota }), /invalid_policy/);
});

test("trusted runtime phase rejects fractional byte limits", () => {
  assert.throws(
    () => trusted({ run: { ...phase, outputBytes: 1024.5 } }),
    /invalid_policy/,
  );
});

test("trusted compile phase rejects resource configuration keys outside its contract", () => {
  const changed = { ...phase, unit: "seconds" };
  assert.throws(() => trusted({ compile: changed }), /invalid_policy/);
});

const ranges = [
  ["cpuTimeMs", 100, 30_000],
  ["wallTimeMs", 100, 60_000],
  ["memoryBytes", 16 * mib, 1024 * mib],
  ["pids", 4, 128],
  ["outputBytes", 64, mib],
] as const satisfies readonly (readonly [keyof PhaseLimits, number, number])[];

for (const phaseName of ["compile", "run"] as const) {
  for (const [key, low, high] of ranges) {
    test(`${phaseName} policy applies independent ${key} bounds`, () => {
      const withLimit = (value: number) =>
        trusted({ [phaseName]: { ...phase, [key]: value } });
      assert.equal(withLimit(low).policy[phaseName][key], low);
      assert.equal(withLimit(high).policy[phaseName][key], high);
      assert.throws(() => withLimit(low - 1), /invalid_policy/);
      assert.throws(() => withLimit(high + 1), /invalid_policy/);
    });
  }
}

test("admission freezes copies of all submitted test and policy data", () => {
  const mutablePhase = { ...phase };
  const mutableTest = { id: "case1", input: "data", expectedOutput: "output" };
  const v = validateInputs(
    { ...example, tests: [mutableTest] },
    { ...policy, run: mutablePhase },
    context(),
  );
  mutablePhase.pids = 20;
  mutableTest.input = "later";
  assert.equal(v.policy.run.pids, 16);
  assert.equal(v.request.tests[0]?.input, "data");
  assert.ok(
    [
      v.request,
      v.request.source,
      v.request.tests,
      v.request.tests[0],
      v.policy,
      v.policy.run,
      v.policy.compile,
    ].every(Object.isFrozen),
  );
});

test("cleanup correlation rejects a missing cancellation signal", () => {
  assert.throws(
    () =>
      validateInputs(example, policy, {
        ...context(),
        signal: undefined as unknown as AbortSignal,
      }),
    /invalid_request/,
  );
});

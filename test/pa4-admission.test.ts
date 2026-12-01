import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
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
import { DurableLedger } from "../src/db/durable-ledger.ts";
import { RateLimiter } from "../src/ai/rate-limiter.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";

const nowMs = 86400000 * 10;

test("submission backpressure leaves admission atomic and preserves receipt replay", (t) => {
  const { repo, labId, now } = workflowFixture(t);
  const first = { source: "int main() {}", idempotencyKey: "first" };
  const receipt = repo.submit(people.student, labId, first, now);
  for (let i = 0; i < 7; i++)
    repo.submit(people.student, labId, { source: first.source }, now);
  assert.throws(
    () => repo.submit(people.student, labId, { source: first.source }, now),
    /pending submissions/i,
  );
  assert.deepEqual(repo.submit(people.student, labId, first, now), receipt);
  assert.equal(repo.db.prepare("SELECT COUNT(*) n FROM jobs").get()?.n, 8);
  const claim = repo.claimJob("queue-worker", { now, leaseMs: 1000 });
  assert.ok(claim);
  repo.recordJudgeResult(claim, { judgeStatus: "WA", tests: ["WA"] }, now);
  assert.equal(
    repo.submit(people.student, labId, { source: first.source }, now).status,
    "queued",
  );
});
const free = {
  provider: "fake",
  maxCalls: 20,
  maxTokens: 50000,
  maxCostMicrousd: 0,
  requestsPerMinute: 9,
  tokensPerMinute: 1000,
  requestsPerDay: 20,
  tokensPerDay: 150,
  concurrency: 2,
  verifiedFree: true,
};

test("daily provider token budget survives minute rollovers and spans labs", (t) => {
  const { repo, labId } = workflowFixture(t);
  const second = Number(
    repo.db
      .prepare(
        "INSERT INTO labs (class_id,deadline) SELECT class_id,deadline FROM labs WHERE id=?",
      )
      .run(labId).lastInsertRowid,
  );
  const ledger = new DurableLedger(repo.db);
  ledger.configure({ labId, ...free });
  ledger.configure({ labId: second, ...free, tokensPerDay: 250 });
  const first = ledger.reserveAttempt({
    labId,
    provider: "fake",
    attemptId: "first",
    reservedTokens: 100,
    now: nowMs,
  });
  assert.ok(first.allowed);
  ledger.settleAttempt({
    reservationId: first.reservationId,
    usage: { tokens: 100, costMicrousd: 0 },
    outcome: "success",
  });
  const next = new DurableLedger(repo.db).reserveAttempt({
    labId: second,
    provider: "fake",
    attemptId: "second",
    reservedTokens: 51,
    now: nowMs + 60001,
  });
  assert.deepEqual(next, { allowed: false, reason: "provider_quota" });
  assert.ok(
    ledger.reserveAttempt({
      labId: second,
      provider: "fake",
      attemptId: "third",
      reservedTokens: 51,
      now: nowMs + 86400000,
    }).allowed,
  );
});

test("a paid policy cannot authorize dispatch under the approved free-only boundary", (t) => {
  const { repo, labId } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    ...free,
    verifiedFree: false,
    maxCostMicrousd: 1000,
  });
  assert.deepEqual(
    ledger.reserveAttempt({
      labId,
      provider: "fake",
      attemptId: "paid",
      reservedTokens: 100,
      reservedCostMicrousd: 1,
      now: nowMs,
    }),
    { allowed: false, reason: "unapproved_budget" },
  );
});

test("provisioned free policy rejects nonzero projected monetary cost", (t) => {
  const { repo, labId } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  ledger.configure({ labId, ...free, maxCostMicrousd: 1000 });
  assert.equal(
    ledger.reserveAttempt({
      labId,
      provider: "fake",
      attemptId: "cost",
      reservedTokens: 0,
      reservedCostMicrousd: 1,
      now: nowMs,
    }).allowed,
    false,
  );
});

test("in-process model quota keeps daily tokens across minute boundaries", () => {
  const limiter = new RateLimiter({
    requestsPerMinute: 9,
    tokensPerMinute: 1000,
    tokensPerDay: 150,
    concurrency: 2,
  });
  const release = limiter.reserve(100, nowMs);
  assert.ok(release);
  release(100);
  release(1);
  assert.equal(limiter.reserve(51, nowMs + 60001), undefined);
  assert.ok(limiter.reserve(51, nowMs + 86400000));
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "leetkob-cli-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = join(root, "data");
  cpSync("test/eval-cases/own", data, { recursive: true });
  const output = join(root, "predictions.jsonl");
  const run = (destination = output, env: Record<string, string> = {}) =>
    execFileSync(
      process.execPath,
      ["src/checker/cli.ts", "--data", data, "--predictions", destination],
      { env: { ...process.env, MODEL_OFF: "1", ...env }, stdio: "pipe" },
    );
  return { root, data, output, run };
}

test("CLI refuses to overwrite input or scoring data", (t) => {
  const { data, run } = fixture(t);
  const labels = join(data, "labels.jsonl"),
    before = readFileSync(labels);
  assert.throws(() => run(labels));
  assert.deepEqual(readFileSync(labels), before);
});

test("CLI rejects a dataset with no admitted solutions", (t) => {
  const { data, run } = fixture(t);
  const folder = join(data, "solutions", "own-sort");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  assert.throws(() => run());
});

test("CLI rejects deductions outside the allowed scale", (t) => {
  const { data, run } = fixture(t);
  writeFileSync(
    join(data, "problems/own-sort/constraints.json"),
    JSON.stringify([{ id: "A", text: "Use recursion.", deduction: 11 }]),
  );
  assert.throws(() => run());
});

test("explicit model-on with no usable provider fails before creating predictions", (t) => {
  const { run } = fixture(t);
  assert.throws(() =>
    run(undefined, {
      MODEL_OFF: "0",
      LLM_PRIMARY: "",
      LLM_FALLBACK: "",
      LLM_FALLBACK_2: "",
    }),
  );
});

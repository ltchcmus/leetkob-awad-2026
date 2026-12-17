import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { CallLog } from "../src/ai/types.ts";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { modelWaitPolicy } from "../src/worker/model-wait.ts";
import type { CheckerOutput, PipelineAdapters } from "../src/worker/types.ts";
import { processOneJob } from "../src/worker/worker.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";

const quota = {
  maxCalls: 40,
  maxTokens: 40_000,
  maxCostMicrousd: 0,
  requestsPerMinute: 10,
  tokensPerMinute: 1000,
  requestsPerDay: 40,
  tokensPerDay: 40_000,
  concurrency: 1,
  verifiedFree: true,
};

test("the durable ledger returns the token reset boundary and distinguishes daily exhaustion", (t) => {
  const { repo, now, labId } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  ledger.configure({ ...quota, labId, provider: "groq" });
  const reserve = (at: number, tokens: number) =>
    ledger.reserveAttempt({
      labId,
      provider: "groq",
      now: at,
      attemptId: randomUUID(),
      reservedTokens: tokens,
      schedule: true,
    });
  const used = reserve(now, 700);
  assert.ok(used.allowed);
  ledger.settleAttempt({
    reservationId: used.reservationId,
    outcome: "success",
    usage: { tokens: 550, costMicrousd: 0 },
  });
  assert.deepEqual(reserve(now + 59999, 451), {
    allowed: false,
    reason: "provider_quota",
    limit: "minute_tokens",
    retryAt: now + 60000,
  });
  ledger.configure({ ...quota, labId, provider: "groq", requestsPerDay: 1 });
  assert.deepEqual(reserve(now + 60000, 451), {
    allowed: false,
    reason: "provider_quota",
    limit: "daily_requests",
  });
  ledger.configure({ ...quota, labId, provider: "groq" });
  assert.ok(reserve(now + 60000, 451).allowed);
});

test("a 429 holds its token charge and respects shared cooldown while an ambiguous POST cannot replay", (t) => {
  const { repo, now, labId, enqueue } = workflowFixture(t);
  enqueue();
  const ledger = new DurableLedger(repo.db);
  ledger.configure({ ...quota, labId, provider: "groq" });
  const claim = repo.claimJob("first", { now, leaseMs: 1000 })!;
  const reserve = (attemptId: string, at: number) =>
    ledger.reserveAttempt({
      labId,
      provider: "groq",
      now: at,
      attemptId,
      reservedTokens: 400,
      schedule: true,
    });
  const rateLimited = reserve(claim.attemptId, now);
  assert.ok(rateLimited.allowed);
  assert.ok(ledger.beginDispatch(rateLimited.reservationId, "model", now));
  ledger.settleAttempt({
    reservationId: rateLimited.reservationId,
    outcome: "uncertain",
    transportOutcome: "rate_limit",
    httpStatus: 429,
    transportLog: JSON.stringify({
      httpStatus: 429,
      providerRetryAt: now + 3000,
    }),
  });
  const settled = repo.db
    .prepare(
      "SELECT state,usage_tokens,reserved_tokens FROM quota_reservations WHERE id=?",
    )
    .get(rateLimited.reservationId);
  assert.deepEqual(Object.values(settled!), ["settled", null, 400]);
  assert.deepEqual(reserve(randomUUID(), now + 2999), {
    allowed: false,
    reason: "provider_quota",
    limit: "provider_cooldown",
    retryAt: now + 3000,
  });
  const resumed = repo.claimJob("second", { now: now + 3000, leaseMs: 1000 })!;
  const dispatch = reserve(resumed.attemptId, now + 3000);
  assert.ok(dispatch.allowed);
  assert.ok(ledger.beginDispatch(dispatch.reservationId, "model", now + 3000));
  const recovered = repo.claimJob("third", { now: now + 4000, leaseMs: 1000 })!;
  assert.deepEqual(reserve(recovered.attemptId, now + 4000), {
    allowed: false,
    reason: "prior_dispatch",
    limit: "prior_dispatch",
  });
});

test("the worker yields a judged submission durably, lets another judge run, and resumes without recompiling", async (t) => {
  const { repo, now, labId, path, enqueue } = workflowFixture(t);
  const first = enqueue();
  const second = repo.submit(
    people.other,
    labId,
    { source: "int main() {}" },
    now + 1,
  );
  let current = now;
  let shouldWait = true;
  const judged: string[] = [];
  const adapters: PipelineAdapters = {
    async runInSandbox(claim) {
      judged.push(claim.submissionId);
      return { kind: "judged", judgeStatus: "AC", tests: ["AC"] };
    },
    async checkSubmission(input) {
      const defer = shouldWait && input.solution === first.submissionId;
      return {
        solution: input.solution,
        evaluations: input.constraints.map(({ id }) =>
          defer && id === "C2"
            ? {
                constraintId: id,
                verdict: "unsure",
                source: "guardrail",
                reason: "quota",
                evidence: [],
              }
            : {
                constraintId: id,
                verdict: "pass",
                source: id === "C2" ? "model" : "hard-rule",
                evidence: [],
              },
        ),
        ...(defer && {
          modelRetryAfterMs: 60000,
          modelQuotaReason: "minute_tokens",
        }),
      };
    },
  };
  const options = { workerId: "worker", now: () => current };
  assert.equal(await processOneJob(repo, adapters, options), "retry");
  assert.equal(
    repo.getSubmissionForStudent(people.student, first.submissionId)
      .judgeVerdict,
    "AC",
  );
  assert.equal(
    repo.db.prepare("SELECT COUNT(*) AS n FROM verdict_sets").get()?.n,
    0,
  );
  current++;
  assert.equal(await processOneJob(repo, adapters, options), "completed");
  assert.deepEqual(judged, [first.submissionId, second.submissionId]);
  const resumedAt = Number(
    repo.db
      .prepare("SELECT available_at FROM jobs WHERE submission_id=?")
      .get(first.submissionId)?.available_at,
  );
  assert.ok(resumedAt >= now + 60000 && resumedAt <= now + 60250);
  const reopened = new WorkflowRepository(path);
  try {
    current = resumedAt - 1;
    assert.equal(await processOneJob(reopened, adapters, options), "idle");
    shouldWait = false;
    current++;
    assert.equal(await processOneJob(reopened, adapters, options), "completed");
    assert.equal(
      reopened.db.prepare("SELECT COUNT(*) AS n FROM verdict_sets").get()?.n,
      2,
    );
    assert.equal(judged.length, 2);
  } finally {
    reopened.close();
  }
});

test("the wait policy never replays schema failures or uncertain dispatched outages", () => {
  const log: CallLog = {
    attempt: 1,
    correlationId: "test",
    provider: "groq",
    model: "model",
    latencyMs: 1,
    pricing: "verified_free",
    cost: { amount: 0, currency: "USD" },
    outcome: "quota",
    dispatched: false,
    quotaRetryAfterMs: 2000,
  };
  const result: CheckerOutput = {
    solution: "solution",
    evaluations: [
      {
        constraintId: "C2",
        verdict: "unsure",
        source: "guardrail",
        reason: "quota",
        evidence: [],
      },
    ],
  };
  assert.equal(modelWaitPolicy(result, [log]).modelRetryAfterMs, 2000);
  assert.equal(
    modelWaitPolicy(result, [
      { ...log, dispatched: true, outcome: "unavailable" },
      log,
    ]).modelRetryAfterMs,
    undefined,
  );
  assert.equal(
    modelWaitPolicy(
      {
        ...result,
        evaluations: [{ ...result.evaluations[0]!, reason: "invalid_schema" }],
      },
      [log],
    ).modelRetryAfterMs,
    undefined,
  );
});

test("confirmed provider 429 retries have a separate durable cap", (t) => {
  const { repo, now, labId, enqueue } = workflowFixture(t);
  enqueue();
  const ledger = new DurableLedger(repo.db);
  ledger.configure({ ...quota, labId, provider: "groq" });
  const reserve = (attemptId: string, at: number) =>
    ledger.reserveAttempt({
      labId,
      provider: "groq",
      now: at,
      attemptId,
      reservedTokens: 100,
      schedule: true,
    });
  const first = repo.claimJob("retry-cap", { now, leaseMs: 1000 })!;
  repo.recordJudgeResult(first, { judgeStatus: "AC", tests: ["AC"] }, now);
  let claim = first;
  for (let index = 0; index < 3; index++) {
    const at = now + index * 5000;
    const entry = reserve(claim.attemptId, at);
    assert.ok(entry.allowed);
    assert.ok(ledger.beginDispatch(entry.reservationId, "synthetic", at));
    ledger.settleAttempt({
      reservationId: entry.reservationId,
      outcome: "uncertain",
      transportOutcome: "rate_limit",
      httpStatus: 429,
      transportLog: JSON.stringify({
        httpStatus: 429,
        providerRetryAt: at + 250,
      }),
    });
    assert.ok(repo.deferModelReview(claim, at, at + 5000));
    claim = repo.claimJob("retry-cap", { now: at + 5000, leaseMs: 1000 })!;
  }
  assert.deepEqual(reserve(claim.attemptId, now + 15000), {
    allowed: false,
    reason: "provider_quota",
    limit: "provider_retry_budget",
  });
});

test("a ready semantic resume can take a turn ahead of older queued judge work", (t) => {
  const { repo, now, labId, enqueue } = workflowFixture(t);
  const first = enqueue();
  const second = repo.submit(
    people.other,
    labId,
    { source: "int main() {}" },
    now + 1,
  );
  const claim = repo.claimJob("initial", { now, leaseMs: 30_000 })!;
  repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
  assert.ok(repo.deferModelReview(claim, now, now + 60_000));
  assert.equal(
    repo.claimJob("resume", {
      now: now + 60_000,
      leaseMs: 30_000,
      preferModel: true,
    })?.submissionId,
    first.submissionId,
  );
  assert.equal(
    repo.claimJob("judge", {
      now: now + 60_000,
      leaseMs: 30_000,
      preferModel: false,
    })?.submissionId,
    second.submissionId,
  );
});

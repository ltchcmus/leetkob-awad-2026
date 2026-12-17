import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { workflowFixture } from "./helpers/workflow.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import { people } from "./helpers/workflow.ts";
import { workerTrace } from "../src/observability.ts";
import {
  persistModelOutcome,
  withDurableQuota,
} from "../src/worker/ledger-provider.ts";

test("sandbox crash is durably quarantined until UUID cleanup reconciliation", (t) => {
  const { repo, path, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("first", { now, leaseMs: 100 })!;
  repo.startSandboxAttempt(claim, now);
  const reopened = new WorkflowRepository(path);
  try {
    assert.equal(
      reopened.claimJob("next", { now: now + 101, leaseMs: 100 }),
      null,
    );
    assert.equal(
      reopened.listQuarantinedAttempts()[0]?.attemptId,
      claim.attemptId,
    );
    reopened.reconcileAttemptCleanup(claim.attemptId, {
      confirmed: false,
      operator: "operator",
      now: now + 102,
    });
    assert.equal(
      reopened.claimJob("next", { now: now + 103, leaseMs: 100 }),
      null,
    );
    reopened.reconcileAttemptCleanup(claim.attemptId, {
      confirmed: true,
      operator: "operator",
      now: now + 104,
    });
    const next = reopened.claimJob("next", { now: now + 105, leaseMs: 100 })!;
    assert.equal(next.previousCleanupConfirmed, true);
    assert.notEqual(next.attemptId, claim.attemptId);
    assert.throws(
      () =>
        repo.recordJudgeResult(
          claim,
          { judgeStatus: "WA", tests: ["WA"] },
          now + 105,
        ),
      /lease-lost/,
    );
  } finally {
    reopened.close();
  }
});

test("submission snapshot retains ordered tests, constraints and limits after lab edits", (t) => {
  const { repo, now, enqueue, labId } = workflowFixture(t);
  enqueue();
  repo.db
    .prepare(
      "UPDATE lab_details SET statement = 'edited', memory_mb = 512 WHERE lab_id = ?",
    )
    .run(labId);
  repo.db
    .prepare("UPDATE lab_tests SET expected_output = 'edited' WHERE lab_id = ?")
    .run(labId);
  repo.db
    .prepare(
      "UPDATE lab_constraints SET deduction_tenths = 99 WHERE lab_id = ?",
    )
    .run(labId);
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  assert.equal(claim.statement, "Return normally.");
  assert.equal(claim.tests[0]?.expectedOutput, "");
  assert.equal(claim.limits.memoryMb, 256);
  assert.equal(claim.constraints[0]?.deductionTenths, 30);
  assert.equal(claim.snapshotVersion, 1);
  repo.submit(people.other, labId, { source: "int main() {}" }, now + 1);
  const next = repo.claimJob("second", { now: now + 1, leaseMs: 1000 })!;
  assert.equal(next.snapshotVersion, 2);
  assert.equal(next.statement, "edited");
  assert.throws(
    () => repo.db.exec("UPDATE submission_snapshots SET payload = '{}'"),
    /immutable/,
  );
});

test("quota reservations survive connections, enforce provider concurrency and settle once", (t) => {
  const { repo, path, now, labId, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "fake",
    maxCalls: 2,
    maxTokens: 1000,
    maxCostMicrousd: 0,
    requestsPerMinute: 2,
    tokensPerMinute: 1000,
    concurrency: 1,
    verifiedFree: true,
  });
  const input = {
    labId,
    provider: "fake",
    attemptId: claim.attemptId,
    reservedTokens: 100,
    now,
  };
  const first = ledger.reserveAttempt(input);
  assert.equal(first.allowed, true);
  if (!first.allowed) return;
  const reopened = new WorkflowRepository(path);
  try {
    const second = new DurableLedger(reopened.db);
    const replay = second.reserveAttempt(input);
    assert.equal(replay.allowed && replay.dispatchAllowed, false);
    assert.equal(
      second.reserveAttempt({ ...input, attemptId: "another-dispatch" })
        .allowed,
      false,
    );
    ledger.settleAttempt({
      reservationId: first.reservationId,
      usage: { tokens: 50, costMicrousd: 0 },
      outcome: "success",
    });
    second.settleAttempt({
      reservationId: first.reservationId,
      usage: { tokens: 1, costMicrousd: 0 },
      outcome: "success",
    });
    assert.equal(
      repo.db.prepare("SELECT usage_tokens FROM quota_reservations").get()
        ?.usage_tokens,
      50,
    );
  } finally {
    reopened.close();
  }
});

test("unapproved model spending fails closed without a reservation", (t) => {
  const { repo, labId, now } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  assert.equal(
    ledger.reserveAttempt({
      labId,
      provider: "paid",
      attemptId: "id",
      reservedTokens: 100,
      now,
    }).allowed,
    false,
  );
  ledger.configure({
    labId,
    provider: "paid",
    maxCalls: 2,
    maxTokens: 1000,
    maxCostMicrousd: 0,
    requestsPerMinute: 2,
    tokensPerMinute: 1000,
    concurrency: 1,
    verifiedFree: false,
  });
  assert.equal(
    ledger.reserveAttempt({
      labId,
      provider: "paid",
      attemptId: "id",
      reservedTokens: 100,
      now,
    }).allowed,
    false,
  );
});

test("uncertain usage keeps its budget and concurrency reservation across restart", (t) => {
  const { repo, path, labId, now } = workflowFixture(t);
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "fake",
    maxCalls: 3,
    maxTokens: 1000,
    maxCostMicrousd: 0,
    requestsPerMinute: 3,
    tokensPerMinute: 1000,
    concurrency: 1,
    verifiedFree: true,
  });
  const first = ledger.reserveAttempt({
    labId,
    provider: "fake",
    attemptId: "one",
    reservedTokens: 100,
    now,
  });
  assert.ok(first.allowed);
  if (!first.allowed) return;
  ledger.settleAttempt({
    reservationId: first.reservationId,
    outcome: "uncertain",
  });
  const reopened = new WorkflowRepository(path);
  try {
    assert.equal(
      new DurableLedger(reopened.db).reserveAttempt({
        labId,
        provider: "fake",
        attemptId: "two",
        reservedTokens: 100,
        now: now + 60001,
      }).allowed,
      false,
    );
  } finally {
    reopened.close();
  }
});

test("durable provider refuses duplicate dispatch and logs only confirmed usage", async (t) => {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  new DurableLedger(repo.db).configure({
    labId,
    provider: "fake",
    maxCalls: 2,
    maxTokens: 10000,
    maxCostMicrousd: 0,
    requestsPerMinute: 2,
    tokensPerMinute: 10000,
    concurrency: 1,
    verifiedFree: true,
  });
  let calls = 0;
  const provider = withDurableQuota(
    {
      id: "fake",
      model: "test",
      quota: { requestsPerMinute: 2, tokensPerMinute: 10000, concurrency: 1 },
      async generate() {
        calls++;
        return {
          kind: "success",
          text: "[]",
          providerRequestId: "synthetic-request-id",
          usage: { inputTokens: 10, outputTokens: 5 },
        };
      },
    },
    { databasePath: path, labId, attemptId: claim.attemptId },
  );
  const signal = new AbortController().signal;
  assert.equal(
    (
      await provider.generate(
        { prompt: "synthetic", maxOutputTokens: 10 },
        signal,
      )
    ).kind,
    "success",
  );
  assert.equal(
    (
      await provider.generate(
        { prompt: "synthetic", maxOutputTokens: 10 },
        signal,
      )
    ).kind,
    "failure",
  );
  assert.equal(calls, 1);
  assert.equal(
    repo.db.prepare("SELECT attempt_id FROM model_call_metadata").get()
      ?.attempt_id,
    claim.attemptId,
  );
  assert.equal(
    repo.db.prepare("SELECT usage_tokens FROM quota_reservations").get()
      ?.usage_tokens,
    15,
  );
});

test("trusted redaction and attempt metadata exclude arbitrary submitted fields", (t) => {
  const { repo, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  assert.throws(
    () =>
      repo.setTrustedIdentities(people.student, people.student.id, ["Name"]),
    /assigned TA/,
  );
  repo.setTrustedIdentities(people.admin, people.student.id, [
    "Synthetic Name",
    "id@student.invalid",
  ]);
  assert.deepEqual(repo.getRedactionContext(claim), [
    people.student.id,
    "Synthetic Name",
    "id@student.invalid",
  ]);
  repo.startSandboxAttempt(claim, now);
  repo.recordAttemptMetadata(
    claim,
    {
      sourceHash: "a".repeat(64),
      snapshotVersion: 1,
      policyVersion: "policy",
      ...{ stderr: "private-secret" },
    },
    now,
  );
  const stored = String(
    repo.db.prepare("SELECT metadata FROM attempt_safety").get()?.metadata,
  );
  assert.doesNotMatch(stored, /stderr|private-secret/);
});

function dispatchFixture(t: TestContext) {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 30000 })!;
  new DurableLedger(repo.db).configure({
    labId,
    provider: "fake",
    maxCalls: 1,
    maxTokens: 10000,
    maxCostMicrousd: 0,
    requestsPerMinute: 1,
    tokensPerMinute: 10000,
    concurrency: 1,
    verifiedFree: true,
  });
  return { repo, path, labId, claim };
}

test("durable dispatch is recorded even when the provider gives no IDs", async (t) => {
  const { repo, path, labId, claim } = dispatchFixture(t);
  const provider = withDurableQuota(
    {
      id: "fake",
      model: "test",
      quota: { requestsPerMinute: 1, tokensPerMinute: 10000, concurrency: 1 },
      async generate() {
        return { kind: "failure", reason: "unavailable", httpStatus: 503 };
      },
    },
    { databasePath: path, labId, attemptId: claim.attemptId },
  );
  const result = await provider.generate(
    { prompt: "synthetic", maxOutputTokens: 10 },
    new AbortController().signal,
  );
  assert.equal(result.kind, "failure");
  const row = repo.db
    .prepare("SELECT reservation_id,transport_outcome FROM model_dispatches")
    .get();
  assert.ok(row?.reservation_id);
  assert.equal(row.transport_outcome, "unavailable");
});

test("operator reconciliation is audited, lease fenced and idempotent across reopen", (t) => {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "fake",
    maxCalls: 1,
    maxTokens: 1000,
    maxCostMicrousd: 0,
    requestsPerMinute: 1,
    tokensPerMinute: 1000,
    concurrency: 1,
    verifiedFree: true,
  });
  const reservation = ledger.reserveAttempt({
    labId,
    provider: "fake",
    attemptId: claim.attemptId,
    reservedTokens: 100,
    now,
  });
  assert.ok(reservation.allowed);
  const input = {
    reservationId: reservation.reservationId,
    operator: "operator",
    reason: "Provider usage verified",
    evidenceRef: "receipt-123",
    tokens: 80,
    now,
  };
  assert.throws(() => ledger.reconcileVerifiedUsage(input), /not_reconcilable/);
  ledger.settleAttempt({
    reservationId: reservation.reservationId,
    outcome: "uncertain",
  });
  const reopened = new WorkflowRepository(path);
  try {
    const operatorLedger = new DurableLedger(reopened.db);
    const verified = { ...input, now: now + 1001 };
    assert.equal(operatorLedger.reconcileVerifiedUsage(verified), "settled");
    assert.equal(ledger.reconcileVerifiedUsage(verified), "replayed");
    assert.throws(
      () => ledger.reconcileVerifiedUsage({ ...verified, tokens: 0 }),
      /conflict/,
    );
    ledger.settleAttempt({
      reservationId: reservation.reservationId,
      usage: { tokens: 1, costMicrousd: 0 },
      outcome: "success",
    });
    assert.equal(
      repo.db.prepare("SELECT usage_tokens FROM quota_reservations").get()
        ?.usage_tokens,
      80,
    );
    assert.equal(
      repo.db
        .prepare("SELECT COUNT(*) AS n FROM quota_reconciliation_audit")
        .get()?.n,
      1,
    );
    assert.equal(
      ledger.reserveAttempt({
        labId,
        provider: "fake",
        attemptId: "next",
        reservedTokens: 1,
        now: now + 86400001,
      }).allowed,
      false,
    );
  } finally {
    reopened.close();
  }
});

test("post-dispatch SQLite contention preserves verified usage without another model call", async (t) => {
  const { repo, path, labId, claim } = dispatchFixture(t);
  let calls = 0;
  let unlock: ReturnType<typeof setTimeout> | undefined;
  const provider = withDurableQuota(
    {
      id: "fake",
      model: "test",
      quota: { requestsPerMinute: 1, tokensPerMinute: 10000, concurrency: 1 },
      async generate() {
        calls++;
        repo.db.exec("BEGIN IMMEDIATE");
        unlock = setTimeout(() => repo.db.exec("ROLLBACK"), 325);
        return {
          kind: "success",
          text: "[]",
          providerRequestId: "fixture-request",
          usage: { inputTokens: 20, outputTokens: 5, reasoningTokens: 2 },
        };
      },
    },
    { databasePath: path, labId, attemptId: claim.attemptId },
  );
  try {
    const stages: string[] = [];
    const result = await workerTrace.run(
      {
        submissionId: claim.submissionId,
        attemptId: claim.attemptId,
        record: (event) => stages.push(event.stage),
      },
      () =>
        provider.generate(
          { prompt: "synthetic", maxOutputTokens: 10 },
          new AbortController().signal,
        ),
    );
    assert.equal(result.kind, "success");
    assert.equal(calls, 1);
    assert.deepEqual(stages, ["model.storage.recovered"]);
    const row = repo.db
      .prepare(
        `SELECT q.state, q.usage_tokens, q.usage_cost,
      d.transport_outcome, m.request_id FROM quota_reservations q
      JOIN model_dispatches d ON d.reservation_id=q.id
      JOIN attempt_model_calls m ON m.attempt_id=d.attempt_id AND m.provider=d.provider`,
      )
      .get();
    assert.equal(row?.state, "settled");
    assert.equal(row?.usage_tokens, 27);
    assert.equal(row?.usage_cost, 0);
    assert.equal(row?.transport_outcome, "success");
    assert.equal(row?.request_id, "fixture-request");
    const replay = await provider.generate(
      { prompt: "synthetic", maxOutputTokens: 10 },
      new AbortController().signal,
    );
    assert.deepEqual(replay, { kind: "failure", reason: "budget" });
    assert.equal(calls, 1);
  } finally {
    clearTimeout(unlock);
    if (repo.db.isTransaction) repo.db.exec("ROLLBACK");
  }
});

test("an expired reservation can recover only before a fenced dispatch marker exists", (t) => {
  const { repo, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 100 })!;
  const ledger = new DurableLedger(repo.db);
  for (const provider of ["undispatched", "dispatched"]) {
    ledger.configure({
      labId,
      provider,
      maxCalls: 10,
      maxTokens: 1000,
      maxCostMicrousd: 0,
      requestsPerMinute: 10,
      tokensPerMinute: 1000,
      concurrency: 1,
      verifiedFree: true,
    });
  }
  const reserve = (provider: string, attemptId: string, timestamp: number) =>
    ledger.reserveAttempt({
      labId,
      provider,
      attemptId,
      now: timestamp,
      reservedTokens: 100,
    });
  const beforeDispatch = reserve("undispatched", claim.attemptId, now);
  const afterDispatch = reserve("dispatched", claim.attemptId, now);
  assert.ok(beforeDispatch.allowed && afterDispatch.allowed);
  assert.equal(
    ledger.beginDispatch(afterDispatch.reservationId, "test", now),
    true,
  );
  assert.equal(
    ledger.beginDispatch(afterDispatch.reservationId, "test", now),
    false,
  );
  assert.equal(reserve("undispatched", "peer", now + 99).allowed, false);
  assert.equal(
    ledger.beginDispatch(beforeDispatch.reservationId, "test", now + 100),
    false,
  );
  assert.equal(reserve("undispatched", "peer", now + 101).allowed, true);
  assert.equal(reserve("dispatched", "peer", now + 101).allowed, false);
  const rows = repo.db
    .prepare(
      `SELECT provider, state, usage_tokens, usage_cost, outcome
    FROM quota_reservations WHERE attempt_id=? ORDER BY provider`,
    )
    .all(claim.attemptId);
  assert.deepEqual(
    rows.map((row) => [
      row.provider,
      row.state,
      row.usage_tokens,
      row.usage_cost,
      row.outcome,
    ]),
    [
      ["dispatched", "reserved", null, null, null],
      ["undispatched", "settled", 0, 0, "expired_before_dispatch"],
    ],
  );
});

function undispatchedFixture(t: TestContext) {
  const { repo, path, labId, claim } = dispatchFixture(t);
  const generate = t.mock.fn(async () => ({
    kind: "success" as const,
    text: "[]",
  }));
  const wrapped = withDurableQuota(
    {
      id: "fake",
      model: "test",
      generate,
      quota: { requestsPerMinute: 1, tokensPerMinute: 10000, concurrency: 1 },
    },
    { databasePath: path, labId, attemptId: claim.attemptId },
  );
  const call = (signal: AbortSignal) =>
    wrapped.generate({ prompt: "synthetic", maxOutputTokens: 10 }, signal);
  return { repo, generate, call };
}

test("a failed pre-POST marker write releases only the undispatched reservation", async (t) => {
  const { repo, generate, call } = undispatchedFixture(t);
  t.mock.method(DurableLedger.prototype, "beginDispatch", () => {
    throw new Error("dispatch marker refused");
  });
  assert.deepEqual(await call(new AbortController().signal), {
    kind: "failure",
    reason: "connection",
  });
  assert.equal(generate.mock.callCount(), 0);
  assert.equal(
    repo.db.prepare("SELECT count(*) n FROM model_dispatches").get()?.n,
    0,
  );
  const reservation = repo.db
    .prepare(
      "SELECT state,usage_tokens,usage_cost,outcome FROM quota_reservations",
    )
    .get();
  assert.equal(reservation?.state, "settled");
  assert.equal(reservation?.usage_tokens, 0);
  assert.equal(reservation?.usage_cost, 0);
  assert.equal(reservation?.outcome, "failed_before_dispatch");
});

test("cancellation after the marker and before transport consumes zero tokens", async (t) => {
  const { repo, generate, call } = undispatchedFixture(t);
  const controller = new AbortController();
  const beginDispatch = DurableLedger.prototype.beginDispatch;
  t.mock.method(
    DurableLedger.prototype,
    "beginDispatch",
    function (
      this: DurableLedger,
      reservationId: string,
      model: string,
      now: number,
    ) {
      const result = beginDispatch.call(this, reservationId, model, now);
      controller.abort();
      return result;
    },
  );
  assert.deepEqual(await call(controller.signal), {
    kind: "failure",
    reason: "cancelled",
  });
  assert.equal(generate.mock.callCount(), 0);
  const row = repo.db
    .prepare(
      `SELECT q.state,q.usage_tokens,d.transport_outcome FROM quota_reservations q
    JOIN model_dispatches d ON d.reservation_id=q.id`,
    )
    .get();
  assert.equal(row?.state, "settled");
  assert.equal(row?.usage_tokens, 0);
  assert.equal(row?.transport_outcome, "cancelled_before_post");
});

test("final worker telemetry distinguishes transport, guard and reservation state", (t) => {
  const { repo, path, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 30000 })!;
  const base = {
    correlationId: "internal-correlation",
    attempt: 1,
    provider: "fake",
    model: "fake-model",
    latencyMs: 3,
    pricing: "synthetic",
  } as const;
  persistModelOutcome(path, claim.attemptId, { ...base, outcome: "budget" });
  const read = () => {
    const row = repo.db
      .prepare("SELECT final_log FROM model_dispatches")
      .get()!;
    return JSON.parse(String(row.final_log));
  };
  assert.equal(read().dispatched, false);
  assert.equal(read().reservationId, null);
  assert.equal(read().outcome, "budget");
  persistModelOutcome(path, claim.attemptId, { ...base, outcome: "quota" });
  assert.equal(read().outcome, "quota");
});

test("verified quota recovery releases concurrency without erasing charged calls or tokens", (t) => {
  const { repo, path, labId, now, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 1000 })!;
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "fake",
    maxCalls: 2,
    maxTokens: 150,
    maxCostMicrousd: 0,
    requestsPerMinute: 2,
    requestsPerDay: 2,
    tokensPerMinute: 150,
    concurrency: 1,
    verifiedFree: true,
  });
  const request = { labId, provider: "fake" };
  const first = ledger.reserveAttempt({
    ...request,
    attemptId: claim.attemptId,
    reservedTokens: 100,
    now,
  });
  assert.ok(first.allowed && first.dispatchAllowed);
  ledger.settleAttempt({
    reservationId: first.reservationId,
    outcome: "uncertain",
  });

  const reopened = new WorkflowRepository(path);
  try {
    const recovery = new DurableLedger(reopened.db);
    const next = (reservedTokens: number) =>
      recovery.reserveAttempt({
        ...request,
        attemptId: "next-attempt",
        reservedTokens,
        now: now + 60001,
      });
    assert.deepEqual(next(50), { allowed: false, reason: "provider_quota" });
    assert.equal(
      recovery.reconcileVerifiedUsage({
        reservationId: first.reservationId,
        operator: "operator",
        evidenceRef: "fake-provider-receipt",
        reason: "Fake provider returned the completed usage receipt",
        tokens: 80,
        now: now + 60001,
      }),
      "settled",
    );
    assert.deepEqual(next(71), { allowed: false, reason: "lab_budget" });
    const second = next(70);
    assert.ok(second.allowed && second.dispatchAllowed);
    recovery.settleAttempt({
      reservationId: second.reservationId,
      usage: { tokens: 40, costMicrousd: 0 },
      outcome: "success",
    });
    assert.deepEqual(
      recovery.reserveAttempt({
        ...request,
        attemptId: "third-attempt",
        reservedTokens: 1,
        now: now + 60002,
      }),
      { allowed: false, reason: "lab_budget" },
    );
    assert.equal(
      reopened.db
        .prepare("SELECT COUNT(*) AS n FROM quota_reconciliation_audit")
        .get()?.n,
      1,
    );
  } finally {
    reopened.close();
  }
});

test("a timed-out dispatch is marked uncertain before its final telemetry is written", (t) => {
  const { repo, path, now, labId, enqueue } = workflowFixture(t);
  enqueue();
  const claim = repo.claimJob("worker", { now, leaseMs: 30000 })!;
  const ledger = new DurableLedger(repo.db);
  ledger.configure({
    labId,
    provider: "fake",
    maxCalls: 2,
    maxTokens: 100,
    maxCostMicrousd: 0,
    requestsPerMinute: 2,
    requestsPerDay: 2,
    tokensPerMinute: 100,
    concurrency: 1,
    verifiedFree: true,
  });
  const reservation = ledger.reserveAttempt({
    labId,
    provider: "fake",
    attemptId: claim.attemptId,
    reservedTokens: 50,
    now,
  });
  assert.ok(reservation.allowed && reservation.dispatchAllowed);
  repo.db
    .prepare(
      "INSERT INTO model_dispatches(attempt_id,provider,reservation_id,started_at,requested_model) VALUES (?,?,?,?,?)",
    )
    .run(claim.attemptId, "fake", reservation.reservationId, now, "fake-model");

  persistModelOutcome(path, claim.attemptId, {
    correlationId: "internal-correlation",
    attempt: 1,
    provider: "fake",
    model: "fake-model",
    latencyMs: 30,
    pricing: "synthetic",
    outcome: "timeout",
  });

  const row = repo.db.prepare("SELECT final_log FROM model_dispatches").get()!;
  assert.equal(JSON.parse(String(row.final_log)).settlement, "uncertain");
  assert.equal(
    ledger.reserveAttempt({
      labId,
      provider: "fake",
      attemptId: "next-attempt",
      reservedTokens: 10,
      now,
    }).allowed,
    false,
  );
  ledger.settleAttempt({
    reservationId: reservation.reservationId,
    usage: { tokens: 40, costMicrousd: 0 },
    outcome: "success",
  });
  assert.equal(
    repo.db.prepare("SELECT state FROM quota_reservations").get()?.state,
    "settled",
  );
});

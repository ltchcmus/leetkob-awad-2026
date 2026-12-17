import assert from "node:assert/strict";
import { test } from "node:test";
import { DurableLedger } from "../src/db/durable-ledger.ts";
import type { ConstraintEvaluation } from "../src/queue/types.ts";
import type { PipelineAdapters } from "../src/worker/types.ts";
import { processOneJob } from "../src/worker/worker.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";

test("80 quota-deferred reviews finish on a controlled clock without replaying the judge or transport", async (t) => {
  const { repo, labId, now } = workflowFixture(t);
  const classId = Number(
    repo.db.prepare("SELECT class_id FROM labs WHERE id=?").get(labId)
      ?.class_id,
  );
  const ledger = new DurableLedger(repo.db);
  const tokenBound = 3650;
  const actualTokens = 856;
  ledger.configure({
    labId,
    provider: "synthetic",
    maxCalls: 80,
    maxTokens: 100_000,
    maxCostMicrousd: 0,
    requestsPerMinute: 10,
    requestsPerDay: 100,
    tokensPerMinute: 8000,
    tokensPerDay: 200_000,
    concurrency: 1,
    verifiedFree: true,
  });
  for (let index = 1; index <= 80; index++) {
    const student = {
      id: "queued-synthetic-" + index,
      role: "student" as const,
    };
    repo.provisionUser(student);
    repo.enrollStudent(people.ta, classId, student.id);
    repo.submit(student, labId, { source: "int main() {}" }, now + index);
  }

  let clock = now + 80;
  let preferModel = true;
  const transport = new Set<string>();
  const sandbox = new Set<string>();
  const admissionTimes: number[] = [];
  const adapters: PipelineAdapters = {
    awaitsSandboxCleanup: true,
    async runInSandbox(claim) {
      assert.ok(!sandbox.has(claim.submissionId));
      sandbox.add(claim.submissionId);
      clock += 2000;
      return { kind: "judged", judgeStatus: "AC", tests: ["AC"] };
    },
    async checkSubmission(input) {
      const reservation = ledger.reserveAttempt({
        labId,
        provider: "synthetic",
        attemptId: input.attemptId!,
        now: clock,
        reservedTokens: tokenBound,
        schedule: true,
      });
      const hard: ConstraintEvaluation = {
        constraintId: "C1",
        verdict: "pass",
        source: "hard-rule",
        evidence: [],
      };
      if (!reservation.allowed) {
        assert.equal(reservation.limit, "minute_tokens");
        assert.ok(
          reservation.retryAt !== undefined && reservation.retryAt > clock,
        );
        return {
          solution: input.solution,
          modelRetryAfterMs: reservation.retryAt - clock,
          evaluations: [
            hard,
            {
              constraintId: "C2",
              verdict: "unsure",
              source: "guardrail",
              reason: "quota",
              evidence: [],
            },
          ],
        };
      }
      assert.ok(!transport.has(input.solution));
      assert.ok(
        ledger.beginDispatch(reservation.reservationId, "synthetic", clock),
      );
      const recent = admissionTimes.filter((at) => at > clock - 60_000);
      assert.ok(
        recent.length < 10 && recent.length * actualTokens + tokenBound <= 8000,
      );
      admissionTimes.push(clock);
      transport.add(input.solution);
      clock += 850;
      ledger.settleAttempt({
        reservationId: reservation.reservationId,
        outcome: "success",
        transportOutcome: "success",
        usage: { tokens: actualTokens, costMicrousd: 0 },
      });
      return {
        solution: input.solution,
        evaluations: [
          hard,
          {
            constraintId: "C2",
            verdict: "pass",
            source: "model",
            evidence: [],
          },
        ],
      };
    },
  };

  for (let step = 0; step < 3000 && transport.size < 80; step++) {
    const result = await processOneJob(repo, adapters, {
      workerId: "controlled-clock",
      now: () => clock,
      preferModel,
    });
    if (result === "idle") {
      const wake = repo.db
        .prepare(
          "SELECT min(available_at) AS wake FROM jobs WHERE state IN ('queued','retry_wait')",
        )
        .get()?.wake;
      assert.ok(typeof wake === "number" && wake > clock);
      clock = wake;
    } else {
      assert.ok(result === "retry" || result === "completed");
      preferModel = !preferModel;
    }
  }
  assert.equal(sandbox.size, 80);
  assert.equal(transport.size, 80);
  assert.equal(
    repo.db.prepare("SELECT COUNT(*) AS n FROM verdict_sets").get()?.n,
    80,
  );
  assert.equal(
    repo.db
      .prepare(
        "SELECT COUNT(*) AS n FROM quota_reservations WHERE state<>'settled'",
      )
      .get()?.n,
    0,
  );
  assert.ok(clock - now < 14 * 60_000);
});

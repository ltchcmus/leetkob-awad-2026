import assert from "node:assert/strict";
import { test } from "node:test";
import { people, workflowFixture } from "./helpers/workflow.ts";
import { httpFixture } from "./integration/publish-readiness.ts";

test("a waiting Groq job wakes for a different verified account and keeps its existing judge result", (t) => {
  const f = workflowFixture(t);
  f.enqueue();
  const claim = f.repo.claimJob("lane", { now: f.now, leaseMs: 30_000 });
  assert.ok(claim);
  f.repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, f.now);
  assert.equal(
    f.repo.deferModelReview(claim, f.now, f.now + 60_000, "default"),
    true,
  );
  const options = { now: f.now + 5_000, leaseMs: 30_000 };
  assert.equal(
    f.repo.claimJob("lane", { ...options, groqQuotaAccount: "default" }),
    null,
  );
  const resumed = f.repo.claimJob("lane", {
    ...options,
    groqQuotaAccount: "independent",
  });
  assert.equal(resumed?.submissionId, claim.submissionId);
  assert.deepEqual(resumed?.judgeResult, { judgeStatus: "AC", tests: ["AC"] });
});

test("only an assigned TA can requeue an unjudged failed job once", async (t) => {
  const f = await httpFixture(t);
  const { submissionId } = f.enqueue();
  f.repo.db
    .prepare(
      "UPDATE jobs SET state='failed',attempt_count=max_attempts WHERE submission_id=?",
    )
    .run(submissionId);
  const path = `/v1/submissions/${submissionId}/retry`;
  assert.equal((await f.request(path, "student", "POST", {})).status, 403);
  assert.equal((await f.request(path, "foreign", "POST", {})).status, 404);
  assert.equal((await f.request(path, "ta", "POST", {})).status, 204);
  assert.equal((await f.request(path, "ta", "POST", {})).status, 409);
  const row = f.repo.db
    .prepare(
      "SELECT state,manual_retry_by,attempt_count,max_attempts FROM jobs WHERE submission_id=?",
    )
    .get(submissionId);
  assert.equal(row?.state, "queued");
  assert.equal(row?.manual_retry_by, people.ta.id);
  assert.equal(row?.attempt_count, 3);
  assert.equal(row?.max_attempts, 4);
});

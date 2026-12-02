import assert from "node:assert/strict";
import { test } from "node:test";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { WorkflowError } from "../src/queue/types.ts";
import {
  finishChecking,
  finalizeForPublication,
  httpFixture,
} from "./integration/publish-readiness.ts";
import { people } from "./helpers/workflow.ts";

async function publishPreparedResult(
  fixture: Awaited<ReturnType<typeof httpFixture>>,
) {
  const submission = fixture.enqueue();
  finishChecking(fixture);
  finalizeForPublication(fixture);
  for (const review of fixture.repo.getReviewQueue(people.ta, fixture.labId)
    .items) {
    const response = await fixture.request(
      `/v1/reviews/${review.reviewId}/decision`,
      "ta",
      "POST",
      {
        decision: "pass",
        evidence: [],
        reason: "Confirmed by teaching staff.",
        expectedVersion: review.reviewVersion,
      },
    );
    assert.equal(response.status, 204);
  }
  const published = await fixture.publish();
  assert.equal(published.status, 200);
  return submission.submissionId;
}

test("student result remains unavailable before publish and exposes only the immutable official result", async (t) => {
  const fixture = await httpFixture(t);
  const submission = fixture.enqueue();

  const before = await fixture.request(
    `/v1/submissions/${submission.submissionId}/result`,
  );
  assert.equal(before.status, 404);
  const beforeBody = await before.text();
  for (const sensitive of [
    "seed",
    "fingerprint",
    "membership",
    "evidence",
    "reason",
    "review",
    "deduction",
  ])
    assert.ok(!beforeBody.toLowerCase().includes(sensitive));

  finishChecking(fixture);
  finalizeForPublication(fixture);
  for (const review of fixture.repo.getReviewQueue(people.ta, fixture.labId)
    .items)
    fixture.repo.reviewConstraint(
      people.ta,
      review.reviewId,
      {
        decision: "pass",
        evidence: [],
        reason: "Confirmed by teaching staff.",
        expectedVersion: review.reviewVersion,
      },
      fixture.now + 60_000,
    );
  assert.equal((await fixture.publish()).status, 200);

  const result = await fixture.request(
    `/v1/submissions/${submission.submissionId}/result`,
  );
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {
    labId: fixture.labId,
    submissionId: submission.submissionId,
    judgeVerdict: "AC",
    markTenths: 100,
    deductions: [],
    publishedAt: new Date(fixture.now + 60_000).toISOString(),
  });
});

test("published results require the owning student and reject other roles", async (t) => {
  const fixture = await httpFixture(t);
  const submissionId = await publishPreparedResult(fixture);
  const path = `/v1/submissions/${submissionId}/result`;

  for (const [token, status] of [
    ["other", 404],
    ["outsider", 404],
    ["foreign", 403],
    ["admin", 403],
    ["unknown", 401],
  ] as const) {
    const response = await fixture.request(path, token);
    assert.equal(response.status, status, token);
  }
  const wrongMethod = await fixture.request(path, "student", "POST", {});
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET");
});

test("published deductions are an immutable snapshot of configured confirmed violations", async (t) => {
  const fixture = await httpFixture(t);
  const submission = fixture.enqueue();
  const claim = fixture.repo.claimJob("deduction-worker", {
    now: fixture.now,
    leaseMs: 30_000,
  });
  assert.ok(claim);
  fixture.repo.recordJudgeResult(
    claim,
    { judgeStatus: "AC", tests: ["AC"] },
    fixture.now,
  );
  assert.equal(
    fixture.repo.completeChecking(
      claim,
      [
        {
          constraintId: "C1",
          verdict: "violation",
          source: "hard-rule",
          evidence: [{ line: 1, text: "int main() { return 0; }" }],
        },
        {
          constraintId: "C2",
          verdict: "pass",
          source: "hard-rule",
          evidence: [],
        },
      ],
      fixture.now,
    ),
    true,
  );
  finalizeForPublication(fixture);
  for (const review of fixture.repo.getReviewQueue(people.ta, fixture.labId)
    .items) {
    fixture.repo.reviewConstraint(
      people.ta,
      review.reviewId,
      {
        decision: review.verdict === "violation" ? "violation" : "pass",
        evidence: review.verdict === "violation" ? review.evidence : [],
        reason: "Confirmed against the submitted source.",
        expectedVersion: review.reviewVersion,
      },
      fixture.now + 60_000,
    );
  }
  assert.equal((await fixture.publish()).status, 200);

  const result = await fixture.request(
    `/v1/submissions/${submission.submissionId}/result`,
  );
  assert.deepEqual((await result.json()).deductions, [
    { constraintId: "C1", deductionTenths: 30 },
  ]);
});

test("published result snapshot survives replay, rejected review changes, and reopen", async (t) => {
  const fixture = await httpFixture(t);
  const submissionId = await publishPreparedResult(fixture);
  const path = `/v1/submissions/${submissionId}/result`;
  const first = await (await fixture.request(path)).text();

  const replay = await fixture.publish();
  assert.equal(replay.status, 200);
  assert.equal(replay.headers.get("idempotent-replayed"), "true");
  const review = fixture.repo.getReviewQueue(people.ta, fixture.labId)
    .items[0]!;
  assert.throws(
    () =>
      fixture.repo.reviewConstraint(
        people.ta,
        review.reviewId,
        {
          decision: "violation",
          evidence: [{ line: 1, text: "int main() { return 0; }" }],
          reason: "Late alteration.",
          expectedVersion: review.reviewVersion,
        },
        fixture.now + 60_001,
      ),
    WorkflowError,
  );
  assert.equal(await (await fixture.request(path)).text(), first);

  const reopened = new WorkflowRepository(fixture.path);
  try {
    assert.deepEqual(
      reopened.getPublishedResultForStudent(people.student, submissionId),
      JSON.parse(first),
    );
  } finally {
    reopened.close();
  }
});

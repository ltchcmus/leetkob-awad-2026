import assert from "node:assert/strict";
import { test } from "node:test";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { Problem } from "../src/problem.ts";
import { WorkflowError } from "../src/queue/types.ts";
import { people, workflowFixture } from "./helpers/workflow.ts";
import {
  finishChecking,
  finalizeForPublication,
} from "./integration/publish-readiness.ts";

test("independent review and publish connections preserve the frozen required-review boundary", (t) => {
  const fixture = workflowFixture(t);
  fixture.enqueue();
  finishChecking(fixture);
  finalizeForPublication(fixture);
  const [first, second] = fixture.repo.getReviewQueue(
    people.ta,
    fixture.labId,
  ).items;
  assert.ok(first);
  assert.ok(second);

  const reviewer = new WorkflowRepository(fixture.path);
  const staleReviewer = new WorkflowRepository(fixture.path);
  try {
    reviewer.db.exec("BEGIN IMMEDIATE");
    assert.throws(
      () =>
        fixture.repo.publish(
          fixture.labId,
          people.ta,
          new Date(fixture.now + 60_000),
        ),
      (error: unknown) =>
        error instanceof Problem && error.kind === "publication-unavailable",
    );
    assert.equal(
      fixture.repo.db
        .prepare("SELECT COUNT(*) AS count FROM publications")
        .get()?.count,
      0,
    );
    reviewer.db.exec("ROLLBACK");

    reviewer.reviewConstraint(
      people.ta,
      first.reviewId,
      {
        decision: "pass",
        evidence: [],
        reason: "Confirmed by teaching staff.",
        expectedVersion: first.reviewVersion,
      },
      fixture.now + 60_000,
    );
    assert.throws(
      () =>
        staleReviewer.reviewConstraint(
          people.ta,
          first.reviewId,
          {
            decision: "violation",
            evidence: [{ line: 1, text: "int main() { return 0; }" }],
            reason: "Stale modification.",
            expectedVersion: first.reviewVersion,
          },
          fixture.now + 60_001,
        ),
      (error: unknown) =>
        error instanceof WorkflowError && error.code === "review-conflict",
    );
    assert.throws(
      () =>
        fixture.repo.publish(
          fixture.labId,
          people.ta,
          new Date(fixture.now + 60_000),
        ),
      (error: unknown) =>
        error instanceof Problem && error.kind === "reviews-pending",
    );
    reviewer.reviewConstraint(
      people.ta,
      second.reviewId,
      {
        decision: "pass",
        evidence: [],
        reason: "Confirmed by teaching staff.",
        expectedVersion: second.reviewVersion,
      },
      fixture.now + 60_000,
    );
    assert.equal(
      fixture.repo.publish(
        fixture.labId,
        people.ta,
        new Date(fixture.now + 60_000),
      ).replayed,
      false,
    );
  } finally {
    if (reviewer.db.isTransaction) reviewer.db.exec("ROLLBACK");
    reviewer.close();
    staleReviewer.close();
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { people } from "./helpers/workflow.ts";
import { AppealsRepository } from "../src/db/appeals.ts";
import {
  finishChecking,
  finalizeForPublication,
  httpFixture,
} from "./integration/publish-readiness.ts";

test("appeals require a published own deduction and audited TA decisions preserve the receipt", async (t) => {
  const fixture = await httpFixture(t);
  const { submissionId } = fixture.enqueue();
  const base = `/v1/submissions/${submissionId}`;
  const input = {
    constraintId: "C1",
    reason: "This function is called only by the test harness.",
  };
  assert.equal((await fixture.request(`${base}/published-source`)).status, 404);
  assert.equal(
    (await fixture.request(`${base}/appeals`, "student", "POST", input)).status,
    404,
  );

  finishChecking(fixture);
  finalizeForPublication(fixture);
  for (const review of fixture.repo.getReviewQueue(people.ta, fixture.labId)
    .items) {
    fixture.repo.reviewConstraint(
      people.ta,
      review.reviewId,
      {
        decision: "violation",
        evidence: [{ line: 1, text: "int main() { return 0; }" }],
        reason: "TA finding in the submitted source.",
        expectedVersion: review.reviewVersion,
      },
      fixture.now + 60_000,
    );
  }
  const published = await fixture.publish();
  assert.equal(published.status, 200);
  const receipt = await published.text();
  const snapshot = fixture.snapshot();
  assert.deepEqual(
    await (await fixture.request(`${base}/published-source`)).json(),
    {
      source: "int main() { return 0; }\n",
    },
  );
  assert.equal(
    (await fixture.request(`${base}/published-source`, "other")).status,
    404,
  );
  assert.equal(
    (await fixture.request(`${base}/detail`, "foreign")).status,
    404,
  );
  assert.equal(
    (await fixture.request(`${base}/appeals`, "other", "POST", input)).status,
    404,
  );
  const original = await (
    await fixture.request(`${base}/published-grade`)
  ).json();
  assert.equal(original.deductions[0].evidence[0].line, 1);
  const [a, b] = await Promise.all([
    fixture.request(`${base}/appeals`, "student", "POST", input),
    fixture.request(`${base}/appeals`, "student", "POST", input),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  const appeal = await a.json();
  assert.equal(appeal.id, (await b.json()).id);
  const decisionPath = `/v1/appeals/${appeal.id}/decision`;
  const accept = {
    decision: "accepted",
    reason: "Rechecked the call in context.",
  };
  assert.equal(
    (await fixture.request(decisionPath, "foreign", "POST", accept)).status,
    404,
  );
  assert.equal(
    (await fixture.request(decisionPath, "ta", "POST", accept)).status,
    200,
  );
  assert.equal(
    (await fixture.request(decisionPath, "ta", "POST", accept)).status,
    200,
  );
  const grade = await (await fixture.request(`${base}/published-grade`)).json();
  assert.equal(grade.effectiveMarkTenths, original.originalMarkTenths + 30);
  assert.equal(grade.deductions[0].appeal.decision.reason, accept.reason);
  const second = {
    constraintId: "C2",
    reason: "Please check the other deduction.",
  };
  assert.throws(
    () =>
      new AppealsRepository(fixture.repo.db).open(
        people.student,
        submissionId,
        second,
        Date.parse(original.appealDeadline),
      ),
    /window has closed/,
  );
  const opened = await fixture.request(
    `${base}/appeals`,
    "student",
    "POST",
    second,
  );
  assert.equal(opened.status, 201);
  const secondPath = `/v1/appeals/${(await opened.json()).id}/decision`;
  const reject = {
    decision: "rejected",
    reason: "The evidence still establishes the violation.",
  };
  assert.equal(
    (await fixture.request(secondPath, "ta", "POST", reject)).status,
    200,
  );
  assert.equal(
    (await fixture.request(secondPath, "ta", "POST", accept)).status,
    409,
  );
  assert.equal(
    (
      await fixture.request(`${base}/appeals`, "student", "POST", {
        ...second,
        reason: "Reopen this appeal.",
      })
    ).status,
    409,
  );
  const finalGrade = await (
    await fixture.request(`${base}/published-grade`)
  ).json();
  const secondDeduction = finalGrade.deductions.find(
    (d: { constraintId: string }) => d.constraintId === "C2",
  );
  assert.equal(secondDeduction.appeal.decision.reason, reject.reason);
  assert.equal(finalGrade.effectiveMarkTenths, grade.effectiveMarkTenths);
  assert.equal((await fixture.publish()).status, 200);
  assert.equal(await (await fixture.publish()).text(), receipt);
  assert.equal(fixture.snapshot(), snapshot);
});

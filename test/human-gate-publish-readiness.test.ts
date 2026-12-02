import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { syntheticAuthenticator } from "../src/auth.ts";
import type { TestContext } from "node:test";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import type { Principal } from "../src/repository.ts";
import type { ConstraintEvaluation, ReviewItem } from "../src/queue/types.ts";

const submittedAt = Date.parse("2026-12-03T08:00:00.000Z");
const publishedAt = submittedAt + 60_000;
const admin: Principal = { id: "readiness-admin", role: "admin" };
const ta: Principal = { id: "readiness-ta", role: "ta" };
const source = "int main() {}\n";

function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "leetkob-g14b-"));
  const repo = new WorkflowRepository(join(directory, "app.db"));
  repo.provisionUser(admin);
  repo.provisionUser(ta);
  const classId = repo.createClass(admin, "G1.4b readiness");
  repo.assignTa(admin, classId, ta.id);
  t.after(() => {
    repo.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return { repo, classId };
}

function evaluation(
  verdict: "pass" | "violation" | "unsure",
): ConstraintEvaluation {
  return {
    constraintId: "C1",
    verdict,
    source: verdict === "unsure" ? "guardrail" : "hard-rule",
    evidence:
      verdict === "violation" ? [{ line: 1, text: "int main() {}" }] : [],
    ...(verdict === "unsure" ? { reason: "Needs TA review." } : {}),
  };
}

function preparePopulation(
  repo: WorkflowRepository,
  classId: number,
  name: string,
) {
  const labId = repo.createLab(ta, {
    classId,
    statement: name,
    deadline: new Date(publishedAt).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "C1", text: "Return normally.", deductionTenths: 10 }],
  });
  const verdicts = [
    ...Array<"pass">(100).fill("pass"),
    ...Array<"violation">(10).fill("violation"),
    ...Array<"unsure">(5).fill("unsure"),
  ];
  for (const [index, verdict] of verdicts.entries()) {
    const student: Principal = {
      id: `${name}-student-${index}`,
      role: "student",
    };
    repo.provisionUser(student);
    repo.enrollStudent(ta, classId, student.id);
    repo.submit(student, labId, { source }, submittedAt);
    const claim = repo.claimJob(`${name}-worker-${index}`, {
      now: submittedAt,
      leaseMs: 10_000,
    });
    assert.ok(claim);
    repo.recordJudgeResult(
      claim,
      { judgeStatus: "AC", tests: ["AC"] },
      submittedAt,
    );
    assert.equal(
      repo.completeChecking(claim, [evaluation(verdict)], submittedAt),
      true,
    );
  }
  const sample = repo.finalizeHumanGateSample(labId, publishedAt, {
    seed: Buffer.alloc(32, 7),
  });
  assert.equal(sample.eligiblePassCount, 100);
  assert.equal(sample.requiredSampleCount, 10);
  const obligations = repo.db
    .prepare(
      `SELECT classification, state, COUNT(*) AS count
       FROM review_obligations obligation
       JOIN submissions submission ON submission.id = obligation.submission_id
       WHERE submission.lab_id = ?
       GROUP BY classification, state
       ORDER BY classification, state`,
    )
    .all(labId)
    .map((row) => ({ ...row }));
  assert.deepEqual(obligations, [
    { classification: "legacy_all", state: "invalidated", count: 90 },
    { classification: "mandatory_unsure", state: "active", count: 5 },
    { classification: "mandatory_violation", state: "active", count: 10 },
    { classification: "sampled_pass", state: "active", count: 10 },
  ]);
  return { labId, sample };
}

function decide(repo: WorkflowRepository, item: ReviewItem) {
  repo.reviewConstraint(
    ta,
    item.reviewId,
    {
      decision: item.verdict === "violation" ? "violation" : "pass",
      evidence: item.verdict === "violation" ? item.evidence : [],
      reason: "Verified against the submitted source.",
      expectedVersion: item.reviewVersion,
    },
    publishedAt,
  );
}

test("G1.4b: 115 persisted verdicts require exactly 25 active Human Gate reviews", (t) => {
  const { repo, classId } = fixture(t);
  for (const classification of [
    "mandatory_violation",
    "mandatory_unsure",
    "sampled_pass",
  ]) {
    const { labId } = preparePopulation(repo, classId, classification);
    const items = repo.getReviewQueue(ta, labId).items;
    assert.equal(items.length, 25);
    assert.equal(
      repo.db
        .prepare("SELECT COUNT(*) AS count FROM verdicts WHERE lab_id = ?")
        .get(labId)?.count,
      115,
    );
    assert.throws(
      () => repo.publish(labId, ta, new Date(publishedAt)),
      /reviews are not complete/i,
    );
    const held = items.find((item) =>
      classification === "sampled_pass"
        ? item.verdict === "pass"
        : item.verdict === classification.replace("mandatory_", ""),
    );
    assert.ok(held);
    for (const item of items)
      if (item.reviewId !== held.reviewId) decide(repo, item);
    assert.throws(
      () => repo.publish(labId, ta, new Date(publishedAt)),
      /reviews are not complete/i,
    );
    decide(repo, held);
    const receipt = JSON.parse(
      repo.publish(labId, ta, new Date(publishedAt)).receipt,
    ) as {
      submissionCount: number;
    };
    assert.equal(receipt.submissionCount, 115);
    assert.equal(
      repo.db
        .prepare(
          `SELECT COUNT(*) AS count FROM reviews review
           JOIN review_obligations obligation ON obligation.review_id = review.id
           JOIN submissions submission ON submission.id = review.submission_id
           WHERE submission.lab_id = ? AND obligation.state = 'invalidated'
             AND review.decision IS NULL`,
        )
        .get(labId)?.count,
      90,
    );
  }
});

test("G3: the frozen 115-verdict summary is private, exact, and advances through HTTP reviews", async (t) => {
  const { repo, classId } = fixture(t);
  const foreign: Principal = { id: "readiness-foreign", role: "ta" };
  repo.provisionUser(foreign);
  const foreignClass = repo.createClass(admin, "Foreign class");
  repo.assignTa(admin, foreignClass, foreign.id);
  const { labId, sample } = preparePopulation(repo, classId, "http-summary");
  const student: Principal = { id: "http-summary-student-0", role: "student" };
  const server = createApp({
    repository: repo,
    authenticate: syntheticAuthenticator([
      { token: "readiness-ta", principal: ta },
      { token: "readiness-foreign", principal: foreign },
      { token: "readiness-student", principal: student },
    ]),
    clock: () => new Date(publishedAt),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const request = (
    path: string,
    token: string,
    method = "GET",
    body?: object,
  ) =>
    fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const path = `/v1/labs/${labId}/human-gate`;
  const summary = await request(path, "readiness-ta");
  assert.equal(summary.status, 200);
  assert.deepEqual(await summary.json(), {
    state: "frozen",
    frozen: true,
    originalVerdictCount: 115,
    eligiblePopulationSize: 100,
    passCount: 100,
    violationCount: 10,
    unsureCount: 5,
    requiredSampledPassCount: 10,
    sampledPassCount: 10,
    nonSampledPassCount: 90,
    requiredReviewCount: 25,
    completedReviewCount: 0,
    pendingReviewCount: 25,
    blockingReasons: ["reviews-pending"],
    publicationReady: false,
  });
  assert.equal(
    JSON.stringify(await (await request(path, "readiness-ta")).json()).includes(
      "seed",
    ),
    false,
  );
  assert.equal((await request(path, "readiness-foreign")).status, 404);
  assert.equal((await request(path, "readiness-student")).status, 403);

  const queue = (await (
    await request(`/v1/labs/${labId}/reviews`, "readiness-ta")
  ).json()) as { items: ReviewItem[] };
  for (const item of queue.items.slice(0, 24)) {
    const decision = item.verdict === "violation" ? "violation" : "pass";
    assert.equal(
      (
        await request(
          `/v1/reviews/${item.reviewId}/decision`,
          "readiness-ta",
          "POST",
          {
            decision,
            evidence: decision === "violation" ? item.evidence : [],
            reason: "Verified against the submitted source.",
            expectedVersion: item.reviewVersion,
          },
        )
      ).status,
      204,
    );
  }
  const progressed = (await (
    await request(path, "readiness-ta")
  ).json()) as Record<string, unknown>;
  assert.equal(progressed.completedReviewCount, 24);
  assert.equal(progressed.pendingReviewCount, 1);
  assert.equal(progressed.publicationReady, false);
  assert.deepEqual(
    sample.selected,
    repo.finalizeHumanGateSample(labId, publishedAt).selected,
  );
});

test("HTTP Human Gate freeze is authorized, deadline-bound and idempotent", async (t) => {
  const { repo, classId } = fixture(t);
  const labId = repo.createLab(ta, {
    classId,
    statement: "Empty lab",
    deadline: new Date(publishedAt).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "C1", text: "Return normally.", deductionTenths: 10 }],
  });
  let now = submittedAt;
  const foreign: Principal = { id: "freeze-foreign", role: "ta" };
  const student: Principal = { id: "freeze-student", role: "student" };
  repo.provisionUser(foreign);
  repo.provisionUser(student);
  const server = createApp({
    repository: repo,
    authenticate: syntheticAuthenticator([
      { token: "owner", principal: ta },
      { token: "foreign", principal: foreign },
      { token: "student", principal: student },
    ]),
    clock: () => new Date(now),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const request = (token: string) =>
    fetch(`http://127.0.0.1:${address.port}/v1/labs/${labId}/human-gate`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
  assert.equal((await request("student")).status, 403);
  assert.equal((await request("foreign")).status, 404);
  assert.notEqual((await request("owner")).status, 200);
  assert.equal(repo.humanGateSummary(ta, labId).frozen, false);
  now = publishedAt;
  const response = await request("owner");
  assert.equal(response.status, 200);
  const summary = await response.json();
  assert.equal(summary.frozen, true);
  assert.equal(summary.sampledPassCount, 0);
  assert.equal(summary.publicationReady, true);
  assert.deepEqual(await (await request("owner")).json(), summary);
  assert.equal(JSON.stringify(summary).includes("seed"), false);
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { schema } from "../src/repository.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import type { Principal } from "../src/repository.ts";
import type { ConstraintEvaluation } from "../src/queue/types.ts";

const now = Date.parse("2026-12-02T10:00:00.000Z");
const admin: Principal = { id: "admin", role: "admin" };
const ta: Principal = { id: "ta", role: "ta" };
const student: Principal = { id: "student", role: "student" };

function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "leetkob-human-gate-"));
  const path = join(directory, "app.db");
  const repo = new WorkflowRepository(path);
  for (const principal of [admin, ta, student]) repo.provisionUser(principal);
  const classId = repo.createClass(admin, "Human Gate");
  repo.assignTa(admin, classId, ta.id);
  repo.enrollStudent(ta, classId, student.id);
  const labId = repo.createLab(ta, {
    classId,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [
      { id: "pass", text: "Use a loop.", deductionTenths: 10 },
      { id: "violation", text: "Do not use `goto`.", deductionTenths: 20 },
      { id: "unsure", text: "Use a stable algorithm.", deductionTenths: 30 },
    ],
  });
  t.after(() => {
    repo.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return { repo, path, labId };
}

function persistAllVerdicts(repo: WorkflowRepository, labId: number) {
  const receipt = repo.submit(student, labId, { source: "int main() {}" }, now);
  const claim = repo.claimJob("worker", { now, leaseMs: 10_000 });
  assert.ok(claim);
  repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
  const evaluations: ConstraintEvaluation[] = [
    {
      constraintId: "pass",
      verdict: "pass",
      source: "hard-rule",
      evidence: [],
    },
    {
      constraintId: "violation",
      verdict: "violation",
      source: "hard-rule",
      evidence: [{ line: 1, text: "int main() {}" }],
    },
    {
      constraintId: "unsure",
      verdict: "unsure",
      source: "guardrail",
      evidence: [],
      reason: "offline_guardrail",
    },
  ];
  assert.equal(repo.completeChecking(claim, evaluations, now), true);
  return receipt.submissionId;
}

test("fresh schema prepares durable human-gate lifecycle tables", (t) => {
  const { repo, labId } = fixture(t);
  for (const table of [
    "review_obligations",
    "human_gate_labs",
    "human_gate_samples",
  ]) {
    assert.ok(
      repo.db
        .prepare(
          "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?",
        )
        .get(table),
      `${table} must exist`,
    );
  }
  assert.equal(
    repo.db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get()?.n,
    10,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_labs WHERE lab_id = ?")
      .get(labId)?.n,
    0,
  );
});

test("checker verdicts remain immutable originals while obligations track legacy review safety", (t) => {
  const { repo, path, labId } = fixture(t);
  const submissionId = persistAllVerdicts(repo, labId);
  const verdicts = repo.db
    .prepare(
      "SELECT constraint_id, verdict, evidence, reason FROM verdicts WHERE submission_id = ? ORDER BY constraint_id",
    )
    .all(submissionId)
    .map((row) => ({ ...row }));
  assert.deepEqual(verdicts, [
    { constraint_id: "pass", verdict: "pass", evidence: "[]", reason: null },
    {
      constraint_id: "unsure",
      verdict: "unsure",
      evidence: "[]",
      reason: "offline_guardrail",
    },
    {
      constraint_id: "violation",
      verdict: "violation",
      evidence: '[{"line":1,"text":"int main() {}"}]',
      reason: null,
    },
  ]);
  const obligations = repo.db
    .prepare(
      "SELECT classification FROM review_obligations WHERE submission_id = ? ORDER BY constraint_id",
    )
    .all(submissionId)
    .map((row) => ({ ...row }));
  assert.deepEqual(obligations, [
    { classification: "legacy_all" },
    { classification: "mandatory_unsure" },
    { classification: "mandatory_violation" },
  ]);
  const review = repo
    .getReviewQueue(ta, labId)
    .items.find((item) => item.constraintId === "violation");
  assert.ok(review);
  repo.reviewConstraint(
    ta,
    review.reviewId,
    {
      decision: "pass",
      evidence: [],
      reason: "TA override",
      expectedVersion: review.reviewVersion,
    },
    now + 1,
  );
  assert.equal(
    repo.db
      .prepare(
        "SELECT verdict FROM verdicts WHERE submission_id = ? AND constraint_id = 'violation'",
      )
      .get(submissionId)?.verdict,
    "violation",
  );
  const reopened = new WorkflowRepository(path);
  try {
    assert.equal(
      reopened.db
        .prepare(
          "SELECT COUNT(*) AS n FROM review_obligations WHERE submission_id = ?",
        )
        .get(submissionId)?.n,
      3,
    );
  } finally {
    reopened.close();
  }
});

test("human-gate persistence rolls back obligations with checker verdicts and rejects duplicates", (t) => {
  const { repo, labId } = fixture(t);
  const receipt = repo.submit(student, labId, { source: "int main() {}" }, now);
  const claim = repo.claimJob("worker", { now, leaseMs: 10_000 });
  assert.ok(claim);
  repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
  repo.db.exec(
    "CREATE TRIGGER fail_obligation BEFORE INSERT ON review_obligations BEGIN SELECT RAISE(ABORT, 'obligation unavailable'); END",
  );
  assert.throws(
    () =>
      repo.completeChecking(
        claim,
        [
          {
            constraintId: "pass",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
          {
            constraintId: "violation",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
          {
            constraintId: "unsure",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
        ],
        now,
      ),
    /obligation unavailable/,
  );
  for (const table of [
    "verdict_sets",
    "verdicts",
    "reviews",
    "review_obligations",
  ]) {
    assert.equal(
      repo.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n,
      0,
    );
  }
  repo.db.exec("DROP TRIGGER fail_obligation");
  assert.equal(
    repo.completeChecking(
      claim,
      [
        {
          constraintId: "pass",
          verdict: "pass",
          source: "hard-rule",
          evidence: [],
        },
        {
          constraintId: "violation",
          verdict: "pass",
          source: "hard-rule",
          evidence: [],
        },
        {
          constraintId: "unsure",
          verdict: "pass",
          source: "hard-rule",
          evidence: [],
        },
      ],
      now,
    ),
    true,
  );
  assert.equal(repo.completeChecking(claim, [], now), false);
  assert.equal(
    repo.db.prepare("SELECT COUNT(*) AS n FROM review_obligations").get()?.n,
    3,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM submissions WHERE id = ?")
      .get(receipt.submissionId)?.n,
    1,
  );
});

test("Range A database upgrades without changing quota, reviews, or migration checksums", () => {
  const directory = mkdtempSync(join(tmpdir(), "leetkob-range-a-"));
  const path = join(directory, "range-a.db");
  const db = new DatabaseSync(path);
  db.exec(schema);
  db.exec(
    "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL) STRICT",
  );
  for (const [version, file] of [
    [1, "001_pa3.sql"],
    [2, "002_persistence.sql"],
    [3, "003_model_dispatch.sql"],
    [4, "004_quota_reconciliation.sql"],
    [5, "005_quota_daily_tokens.sql"],
  ] as const) {
    const sql = readFileSync(
      new URL(`../src/db/migrations/${file}`, import.meta.url),
      "utf8",
    );
    db.exec(sql);
    const checksum = createHash("sha256").update(sql).digest("hex");
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(
      version,
      checksum,
    );
  }
  db.exec(
    "INSERT INTO labs(id, class_id, deadline) VALUES (1, 1, '2026-12-03T00:00:00.000Z'); INSERT INTO quota_policies(lab_id, provider, max_calls, max_tokens, max_cost, rpd, rpm, tpm, concurrency, verified_free, tpd) VALUES (1, 'fake', 1, 2, 0, 1, 1, 2, 1, 1, 3);",
  );
  db.close();
  const upgraded = new WorkflowRepository(path);
  try {
    assert.deepEqual(
      {
        ...upgraded.db
          .prepare("SELECT max_tokens, tpd FROM quota_policies")
          .get(),
      },
      { max_tokens: 2, tpd: 3 },
    );
    assert.equal(
      upgraded.db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get()
        ?.n,
      10,
    );
  } finally {
    upgraded.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("sampling freezes the current pass population once with a deterministic test seed", (t) => {
  const { repo, path, labId } = fixture(t);
  const submissionId = persistAllVerdicts(repo, labId);
  const first = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 7),
  });
  assert.equal(first.eligiblePassCount, 1);
  assert.equal(first.requiredSampleCount, 1);
  assert.deepEqual(first.selected, [{ submissionId, constraintId: "pass" }]);
  assert.deepEqual(
    repo.finalizeHumanGateSample(labId, now + 60_001, {
      seed: Buffer.alloc(32, 8),
    }),
    first,
  );
  const reopened = new WorkflowRepository(path);
  try {
    assert.deepEqual(
      reopened.finalizeHumanGateSample(labId, now + 60_002, {
        seed: Buffer.alloc(32, 9),
      }),
      first,
    );
  } finally {
    reopened.close();
  }
});

test("sampling refuses premature or incomplete populations", (t) => {
  const { repo, labId } = fixture(t);
  assert.throws(
    () =>
      repo.finalizeHumanGateSample(labId, now, { seed: Buffer.alloc(32, 1) }),
    /deadline-passed/,
  );
  repo.submit(student, labId, { source: "int main() {}" }, now);
  assert.throws(
    () =>
      repo.finalizeHumanGateSample(labId, now + 60_000, {
        seed: Buffer.alloc(32, 1),
      }),
    /reviews are not complete/,
  );
});

test("sampling uses ceil ten-percent membership for every required population", (t) => {
  const { repo } = fixture(t);
  const classId = repo.createClass(admin, "Sampling matrix");
  repo.assignTa(admin, classId, ta.id);
  const labId = repo.createLab(ta, {
    classId,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "pass", text: "Return normally.", deductionTenths: 0 }],
  });
  for (const [population, expected] of [
    [0, 0],
    [1, 1],
    [9, 1],
    [10, 1],
    [11, 2],
    [19, 2],
    [20, 2],
    [21, 3],
    [100, 10],
  ] as const) {
    const caseLab = repo.createLab(ta, {
      classId,
      statement: "Return zero.",
      deadline: new Date(now + 60_000).toISOString(),
      tests: [{ input: "", expectedOutput: "" }],
      constraints: [
        { id: "pass", text: "Return normally.", deductionTenths: 0 },
      ],
    });
    const eligible = new Set<string>();
    for (let index = 0; index < population; index++) {
      const user: Principal = {
        id: `matrix-${population}-${index}`,
        role: "student",
      };
      repo.provisionUser(user);
      repo.enrollStudent(ta, classId, user.id);
      const receipt = repo.submit(
        user,
        caseLab,
        { source: "int main() {}" },
        now,
      );
      const claim = repo.claimJob(`matrix-worker-${population}-${index}`, {
        now,
        leaseMs: 10_000,
      });
      assert.ok(claim);
      repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
      assert.equal(
        repo.completeChecking(
          claim,
          [
            {
              constraintId: "pass",
              verdict: "pass",
              source: "hard-rule",
              evidence: [],
            },
          ],
          now,
        ),
        true,
      );
      eligible.add(`${receipt.submissionId}:pass`);
    }
    const sample = repo.finalizeHumanGateSample(caseLab, now + 60_000, {
      seed: Buffer.alloc(32, population + 1),
    });
    const returned = sample.selected.map(
      (item) => `${item.submissionId}:${item.constraintId}`,
    );
    assert.equal(sample.eligiblePassCount, population);
    assert.equal(sample.requiredSampleCount, expected);
    assert.equal(returned.length, expected);
    assert.equal(new Set(returned).size, expected);
    assert.ok(returned.every((item) => eligible.has(item)));
    const stored = repo.db
      .prepare(
        "SELECT submission_id, constraint_id FROM human_gate_samples WHERE lab_id=? ORDER BY submission_id, constraint_id",
      )
      .all(caseLab)
      .map((row) => `${row.submission_id}:${row.constraint_id}`);
    assert.deepEqual([...stored].sort(), [...returned].sort());
    assert.deepEqual(
      repo.finalizeHumanGateSample(caseLab, now + 60_001, {
        seed: Buffer.alloc(32, 255),
      }),
      sample,
    );
  }
  assert.ok(labId > 0);
});

test("sampling is deterministic across identical persisted populations and canonical candidate order", (t) => {
  const { repo, path } = fixture(t);
  const classId = repo.createClass(admin, "Sampling isolation");
  repo.assignTa(admin, classId, ta.id);
  const labId = repo.createLab(ta, {
    classId,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "C", text: "Return normally.", deductionTenths: 0 }],
  });
  for (let index = 0; index < 11; index++) {
    const actor: Principal = { id: `random-${index}`, role: "student" };
    repo.provisionUser(actor);
    repo.enrollStudent(ta, classId, actor.id);
    repo.submit(actor, labId, { source: "int main() {}" }, now);
    const claim = repo.claimJob(`random-worker-${index}`, {
      now,
      leaseMs: 10_000,
    });
    assert.ok(claim);
    repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
    assert.equal(
      repo.completeChecking(
        claim,
        [
          {
            constraintId: "C",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
        ],
        now,
      ),
      true,
    );
  }
  const orderedPopulation = repo.db
    .prepare(
      "SELECT v.submission_id || ':' || v.constraint_id AS member FROM counted_heads h JOIN submissions s ON s.id=h.submission_id JOIN verdicts v ON v.submission_id=s.id WHERE s.lab_id=? AND v.verdict='pass' ORDER BY v.submission_id, v.constraint_id",
    )
    .all(labId)
    .map((row) => row.member);
  const copies = [
    join(tmpdir(), `leetkob-human-gate-copy-a-${Date.now()}.db`),
    join(tmpdir(), `leetkob-human-gate-copy-b-${Date.now()}.db`),
    join(tmpdir(), `leetkob-human-gate-copy-c-${Date.now()}.db`),
  ];
  for (const copy of copies) copyFileSync(path, copy);
  const first = new WorkflowRepository(copies[0]!);
  const second = new WorkflowRepository(copies[1]!);
  const third = new WorkflowRepository(copies[2]!);
  t.after(() => {
    first.close();
    second.close();
    third.close();
    copies.forEach((copy) => rmSync(copy, { force: true }));
  });
  const seed = Buffer.alloc(32, 4);
  const firstSample = first.finalizeHumanGateSample(labId, now + 60_000, {
    seed,
  });
  const secondSample = second.finalizeHumanGateSample(labId, now + 60_000, {
    seed,
  });
  const thirdSample = third.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 5),
  });
  const firstMembers = firstSample.selected.map(
    (item) => `${item.submissionId}:${item.constraintId}`,
  );
  const thirdMembers = thirdSample.selected.map(
    (item) => `${item.submissionId}:${item.constraintId}`,
  );
  assert.deepEqual(secondSample.selected, firstSample.selected);
  assert.notDeepEqual(thirdMembers, firstMembers);
  assert.notDeepEqual(firstMembers, orderedPopulation.slice(0, 2));
  assert.equal(new Set(firstMembers).size, firstSample.requiredSampleCount);
  assert.deepEqual(firstMembers, [...firstMembers].sort());
  assert.ok(firstMembers.every((member) => orderedPopulation.includes(member)));
});

test("sampling isolates current accepted complete pass verdicts from mixed persisted data", (t) => {
  const { repo } = fixture(t);
  const classId = repo.createClass(admin, "Eligibility isolation");
  repo.assignTa(admin, classId, ta.id);
  const createLab = () =>
    repo.createLab(ta, {
      classId,
      statement: "Return zero.",
      deadline: new Date(now + 60_000).toISOString(),
      tests: [{ input: "", expectedOutput: "" }],
      constraints: [
        { id: "pass", text: "Return normally.", deductionTenths: 0 },
        { id: "violation", text: "No goto.", deductionTenths: 0 },
        { id: "unsure", text: "Stable.", deductionTenths: 0 },
      ],
    });
  const complete = (
    actor: Principal,
    labId: number,
    prefix: string,
    verdicts: ConstraintEvaluation[],
  ) => {
    const receipt = repo.submit(actor, labId, { source: "int main() {}" }, now);
    const claim = repo.claimJob(`${prefix}-worker`, { now, leaseMs: 10_000 });
    assert.ok(claim);
    repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
    assert.equal(repo.completeChecking(claim, verdicts, now), true);
    return receipt.submissionId;
  };
  const passVerdicts: ConstraintEvaluation[] = [
    {
      constraintId: "pass",
      verdict: "pass",
      source: "hard-rule",
      evidence: [],
    },
    {
      constraintId: "violation",
      verdict: "violation",
      source: "hard-rule",
      evidence: [{ line: 1, text: "int main() {}" }],
    },
    {
      constraintId: "unsure",
      verdict: "unsure",
      source: "guardrail",
      evidence: [],
      reason: "fixture",
    },
  ];
  const noPassVerdicts: ConstraintEvaluation[] = [
    {
      constraintId: "pass",
      verdict: "violation",
      source: "hard-rule",
      evidence: [{ line: 1, text: "int main() {}" }],
    },
    {
      constraintId: "violation",
      verdict: "violation",
      source: "hard-rule",
      evidence: [{ line: 1, text: "int main() {}" }],
    },
    {
      constraintId: "unsure",
      verdict: "unsure",
      source: "guardrail",
      evidence: [],
      reason: "fixture",
    },
  ];
  const labId = createLab();
  const otherLab = createLab();
  const eligible: Principal = { id: "eligible", role: "student" };
  const stale: Principal = { id: "stale", role: "student" };
  const nonAccepted: Principal = { id: "non-accepted", role: "student" };
  const mixed: Principal = { id: "mixed", role: "student" };
  const other: Principal = { id: "other-lab", role: "student" };
  for (const actor of [eligible, stale, nonAccepted, mixed, other]) {
    repo.provisionUser(actor);
    repo.enrollStudent(ta, classId, actor.id);
  }
  const eligibleSubmissionId = complete(
    eligible,
    labId,
    "eligible",
    passVerdicts,
  );
  const staleSubmissionId = complete(stale, labId, "stale-first", passVerdicts);
  complete(stale, labId, "stale-second", noPassVerdicts);
  const nonAcceptedReceipt = repo.submit(
    nonAccepted,
    labId,
    { source: "int main() {}" },
    now,
  );
  const nonAcceptedClaim = repo.claimJob("non-accepted-worker", {
    now,
    leaseMs: 10_000,
  });
  assert.ok(nonAcceptedClaim);
  repo.recordJudgeResult(
    nonAcceptedClaim,
    { judgeStatus: "WA", tests: ["WA"] },
    now,
  );
  const mixedSubmissionId = complete(mixed, labId, "mixed", noPassVerdicts);
  const otherSubmissionId = complete(other, otherLab, "other", passVerdicts);
  const sample = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 9),
  });
  assert.equal(sample.eligiblePassCount, 1);
  assert.deepEqual(sample.selected, [
    { submissionId: eligibleSubmissionId, constraintId: "pass" },
  ]);
  assert.ok(
    !sample.selected.some((item) => item.submissionId === staleSubmissionId),
  );
  assert.ok(
    !sample.selected.some((item) => item.submissionId === mixedSubmissionId),
  );
  assert.ok(
    !sample.selected.some(
      (item) => item.submissionId === nonAcceptedReceipt.submissionId,
    ),
  );
  assert.ok(
    !sample.selected.some((item) => item.submissionId === otherSubmissionId),
  );
  assert.equal(
    repo.finalizeHumanGateSample(otherLab, now + 60_000, {
      seed: Buffer.alloc(32, 10),
    }).eligiblePassCount,
    1,
  );

  const incompleteLab = createLab();
  const incomplete: Principal = { id: "incomplete", role: "student" };
  repo.provisionUser(incomplete);
  repo.enrollStudent(ta, classId, incomplete.id);
  repo.submit(incomplete, incompleteLab, { source: "int main() {}" }, now);
  assert.throws(
    () =>
      repo.finalizeHumanGateSample(incompleteLab, now + 60_000, {
        seed: Buffer.alloc(32, 11),
      }),
    /reviews are not complete/,
  );
});

test("sampling membership rejects duplicate and cross-lab pass verdicts", (t) => {
  const { repo, labId } = fixture(t);
  const primarySubmissionId = persistAllVerdicts(repo, labId);
  const sample = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 12),
  });
  const primaryCountedId = repo.db
    .prepare("SELECT counted_id FROM submissions WHERE id=?")
    .get(primarySubmissionId) as { counted_id: number };
  assert.throws(
    () =>
      repo.db
        .prepare(
          "INSERT INTO human_gate_samples(lab_id,counted_id,submission_id,constraint_id,selected_at) VALUES (?,?,?,?,?)",
        )
        .run(
          labId,
          primaryCountedId.counted_id,
          primarySubmissionId,
          "pass",
          now,
        ),
    /UNIQUE constraint failed/,
  );
  const classId = repo.db
    .prepare("SELECT class_id FROM labs WHERE id=?")
    .get(labId) as { class_id: number };
  const otherLabId = repo.createLab(ta, {
    classId: classId.class_id,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [
      { id: "pass", text: "Use a loop.", deductionTenths: 10 },
      { id: "violation", text: "No goto.", deductionTenths: 20 },
      { id: "unsure", text: "Stable.", deductionTenths: 30 },
    ],
  });
  const otherSubmissionId = persistAllVerdicts(repo, otherLabId);
  const otherCountedId = repo.db
    .prepare("SELECT counted_id FROM submissions WHERE id=?")
    .get(otherSubmissionId) as { counted_id: number };
  assert.throws(
    () =>
      repo.db
        .prepare(
          "INSERT INTO human_gate_samples(lab_id,counted_id,submission_id,constraint_id,selected_at) VALUES (?,?,?,?,?)",
        )
        .run(labId, otherCountedId.counted_id, otherSubmissionId, "pass", now),
    /human gate sample must reference a local pass verdict/,
  );
  assert.deepEqual(
    repo.finalizeHumanGateSample(labId, now + 60_001, {
      seed: Buffer.alloc(32, 13),
    }),
    sample,
  );
});

test("sampling metadata and empty samples survive restart without replacement", (t) => {
  const { repo, path, labId } = fixture(t);
  const submissionId = persistAllVerdicts(repo, labId);
  const sample = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 14),
  });
  const stored = repo.db
    .prepare(
      "SELECT sample_id, eligible_pass_count, required_sample_count, verdict_set_fingerprint, sample_seed_digest, sampled_at FROM human_gate_labs WHERE lab_id=?",
    )
    .get(labId) as {
    sample_id: string;
    eligible_pass_count: number;
    required_sample_count: number;
    verdict_set_fingerprint: string;
    sample_seed_digest: string;
    sampled_at: number;
  };
  assert.deepEqual(
    {
      sample_id: stored.sample_id,
      eligible_pass_count: stored.eligible_pass_count,
      required_sample_count: stored.required_sample_count,
      sampled_at: stored.sampled_at,
    },
    {
      sample_id: sample.sampleId,
      eligible_pass_count: 1,
      required_sample_count: 1,
      sampled_at: now + 60_000,
    },
  );
  assert.equal(
    stored.verdict_set_fingerprint,
    createHash("sha256").update(`${submissionId}:pass`).digest("hex"),
  );
  assert.equal(
    stored.sample_seed_digest,
    createHash("sha256").update(Buffer.alloc(32, 14)).digest("hex"),
  );
  const reopened = new WorkflowRepository(path);
  assert.deepEqual(
    reopened.finalizeHumanGateSample(labId, now + 60_001, {
      seed: Buffer.alloc(32, 15),
    }),
    sample,
  );
  assert.deepEqual(
    reopened.db
      .prepare(
        "SELECT submission_id, constraint_id FROM human_gate_samples WHERE lab_id=?",
      )
      .all(labId)
      .map((row) => ({ ...row })),
    [{ submission_id: submissionId, constraint_id: "pass" }],
  );
  const classId = repo.db
    .prepare("SELECT class_id FROM labs WHERE id=?")
    .get(labId) as { class_id: number };
  const emptyLabId = repo.createLab(ta, {
    classId: classId.class_id,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "pass", text: "Return normally.", deductionTenths: 0 }],
  });
  const empty = repo.finalizeHumanGateSample(emptyLabId, now + 60_000, {
    seed: Buffer.alloc(32, 16),
  });
  assert.deepEqual(empty, {
    sampleId: empty.sampleId,
    eligiblePassCount: 0,
    requiredSampleCount: 0,
    selected: [],
  });
  assert.deepEqual(
    reopened.finalizeHumanGateSample(emptyLabId, now + 60_001, {
      seed: Buffer.alloc(32, 17),
    }),
    empty,
  );
  reopened.close();
});

test("sampling rolls back metadata and partial membership before a safe retry", (t) => {
  const { repo, labId } = fixture(t);
  persistAllVerdicts(repo, labId);
  repo.db.exec(
    "CREATE TRIGGER fail_sample_metadata BEFORE INSERT ON human_gate_samples BEGIN SELECT RAISE(ABORT, 'sample membership unavailable'); END",
  );
  assert.throws(
    () =>
      repo.finalizeHumanGateSample(labId, now + 60_000, {
        seed: Buffer.alloc(32, 18),
      }),
    /sample membership unavailable/,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_labs WHERE lab_id=?")
      .get(labId)?.n,
    0,
  );
  assert.equal(
    repo.db.prepare("SELECT COUNT(*) AS n FROM human_gate_samples").get()?.n,
    0,
  );
  repo.db.exec("DROP TRIGGER fail_sample_metadata");
  const retry = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 18),
  });
  assert.equal(retry.selected.length, 1);

  const classId = repo.db
    .prepare("SELECT class_id FROM labs WHERE id=?")
    .get(labId) as { class_id: number };
  const partialLabId = repo.createLab(ta, {
    classId: classId.class_id,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "pass", text: "Return normally.", deductionTenths: 0 }],
  });
  for (let index = 0; index < 11; index++) {
    const actor: Principal = { id: `atomic-${index}`, role: "student" };
    repo.provisionUser(actor);
    repo.enrollStudent(ta, classId.class_id, actor.id);
    repo.submit(actor, partialLabId, { source: "int main() {}" }, now);
    const claim = repo.claimJob(`atomic-worker-${index}`, {
      now,
      leaseMs: 10_000,
    });
    assert.ok(claim);
    repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
    assert.equal(
      repo.completeChecking(
        claim,
        [
          {
            constraintId: "pass",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
        ],
        now,
      ),
      true,
    );
  }
  repo.db.exec(
    "CREATE TRIGGER fail_second_sample BEFORE INSERT ON human_gate_samples WHEN (SELECT COUNT(*) FROM human_gate_samples WHERE lab_id=NEW.lab_id) = 1 BEGIN SELECT RAISE(ABORT, 'second membership unavailable'); END",
  );
  assert.throws(
    () =>
      repo.finalizeHumanGateSample(partialLabId, now + 60_000, {
        seed: Buffer.alloc(32, 19),
      }),
    /second membership unavailable/,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_labs WHERE lab_id=?")
      .get(partialLabId)?.n,
    0,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_samples WHERE lab_id=?")
      .get(partialLabId)?.n,
    0,
  );
  repo.db.exec("DROP TRIGGER fail_second_sample");
  const recovered = repo.finalizeHumanGateSample(partialLabId, now + 60_000, {
    seed: Buffer.alloc(32, 19),
  });
  assert.equal(recovered.selected.length, 2);
  assert.equal(
    new Set(recovered.selected.map((item) => item.submissionId)).size,
    2,
  );
});

test("independent SQLite connections serialize finalization and replay one sample", (t) => {
  const { repo, path, labId } = fixture(t);
  persistAllVerdicts(repo, labId);
  const competing = new WorkflowRepository(path);
  repo.db.exec("BEGIN IMMEDIATE");
  try {
    assert.throws(
      () =>
        competing.finalizeHumanGateSample(labId, now + 60_000, {
          seed: Buffer.alloc(32, 20),
        }),
      /temporarily unavailable/,
    );
  } finally {
    repo.db.exec("ROLLBACK");
  }
  const winner = repo.finalizeHumanGateSample(labId, now + 60_000, {
    seed: Buffer.alloc(32, 20),
  });
  assert.deepEqual(
    competing.finalizeHumanGateSample(labId, now + 60_001, {
      seed: Buffer.alloc(32, 21),
    }),
    winner,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_labs WHERE lab_id=?")
      .get(labId)?.n,
    1,
  );
  assert.equal(
    repo.db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_samples WHERE lab_id=?")
      .get(labId)?.n,
    1,
  );
  competing.close();
});

test("finalization activates sampled pass obligations and freezes population changes", (t) => {
  const { repo, labId } = fixture(t);
  const classId = repo.db
    .prepare("SELECT class_id FROM labs WHERE id=?")
    .get(labId) as { class_id: number };
  const samplingLabId = repo.createLab(ta, {
    classId: classId.class_id,
    statement: "Return zero.",
    deadline: new Date(now + 60_000).toISOString(),
    tests: [{ input: "", expectedOutput: "" }],
    constraints: [{ id: "pass", text: "Return normally.", deductionTenths: 0 }],
  });
  for (let index = 0; index < 11; index++) {
    const actor: Principal = { id: `lifecycle-${index}`, role: "student" };
    repo.provisionUser(actor);
    repo.enrollStudent(ta, classId.class_id, actor.id);
    repo.submit(actor, samplingLabId, { source: "int main() {}" }, now);
    const claim = repo.claimJob(`lifecycle-worker-${index}`, {
      now,
      leaseMs: 10_000,
    });
    assert.ok(claim);
    repo.recordJudgeResult(claim, { judgeStatus: "AC", tests: ["AC"] }, now);
    assert.equal(
      repo.completeChecking(
        claim,
        [
          {
            constraintId: "pass",
            verdict: "pass",
            source: "hard-rule",
            evidence: [],
          },
        ],
        now,
      ),
      true,
    );
  }
  const sample = repo.finalizeHumanGateSample(samplingLabId, now + 60_000, {
    seed: Buffer.alloc(32, 22),
  });
  assert.equal(sample.requiredSampleCount, 2);
  assert.deepEqual(
    repo.db
      .prepare(
        "SELECT classification, state, COUNT(*) AS n FROM review_obligations o JOIN submissions s ON s.id=o.submission_id WHERE s.lab_id=? GROUP BY classification, state ORDER BY classification, state",
      )
      .all(samplingLabId)
      .map((row) => ({ ...row })),
    [
      { classification: "legacy_all", state: "invalidated", n: 9 },
      { classification: "sampled_pass", state: "active", n: 2 },
    ],
  );
  assert.equal(repo.getReviewQueue(ta, samplingLabId).items.length, 2);
  const inactiveReviewId = repo.db
    .prepare(
      "SELECT r.id FROM reviews r JOIN review_obligations o ON o.review_id=r.id JOIN submissions s ON s.id=r.submission_id WHERE s.lab_id=? AND o.state='invalidated' LIMIT 1",
    )
    .get(samplingLabId) as { id: string };
  assert.throws(
    () =>
      repo.reviewConstraint(
        ta,
        inactiveReviewId.id,
        {
          decision: "pass",
          evidence: [],
          reason: "must not revive stale review",
          expectedVersion: 0,
        },
        now + 60_001,
      ),
    /requested resource was not found/,
  );
  const afterFreeze: Principal = { id: "after-freeze", role: "student" };
  repo.provisionUser(afterFreeze);
  repo.enrollStudent(ta, classId.class_id, afterFreeze.id);
  assert.throws(
    () =>
      repo.submit(afterFreeze, samplingLabId, { source: "int main() {}" }, now),
    /human-gate-frozen/,
  );
});

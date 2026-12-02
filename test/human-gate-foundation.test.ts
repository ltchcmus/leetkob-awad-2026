import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
    7,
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
    "INSERT INTO labs VALUES (1, 1, '2026-12-03T00:00:00.000Z'); INSERT INTO quota_policies(lab_id, provider, max_calls, max_tokens, max_cost, rpd, rpm, tpm, concurrency, verified_free, tpd) VALUES (1, 'fake', 1, 2, 0, 1, 1, 2, 1, 1, 3);",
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
      7,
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

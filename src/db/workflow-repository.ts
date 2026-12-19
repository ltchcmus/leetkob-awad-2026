import { AttemptPersistence } from "./attempt-persistence.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import { PublicationRepository } from "../repository.ts";
import type { Principal } from "../repository.ts";
import { Problem } from "../problem.ts";
import { modelWaitMinDelayMs, WorkflowError } from "../queue/types.ts";
import type {
  Claim,
  Constraint,
  ConstraintEvaluation,
  EvidenceLine,
  JudgeResult,
  JudgeVerdict,
  LabTest,
  Limits,
  ReviewDecision,
  ReviewItem,
  StudentStatus,
  SubmissionReceipt,
} from "../queue/types.ts";

const judgeVerdicts = new Set(["AC", "WA", "TLE", "MLE", "RE", "CE"]);
const maxModelWaitMs = 14 * 60_000;
const maxModelDeferrals = Math.ceil(maxModelWaitMs / modelWaitMinDelayMs);
type SubmissionRow = {
  id: string;
  lab_id: number;
  counted_id: number;
  source: string;
  received_at: number;
  judge_status: JudgeVerdict | null;
  test_results: string;
};
type JobRow = {
  id: string;
  submission_id: string;
  state: string;
  attempt_count: number;
  max_attempts: number;
  lease_token: string | null;
  lease_expires_at: number | null;
  last_error_code: string | null;
};

export class WorkflowRepository extends PublicationRepository {
  private one<T>(sql: string, ...parameters: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...parameters) as unknown as T | undefined;
  }

  private all<T>(sql: string, ...parameters: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...parameters) as unknown as T[];
  }

  finalizeHumanGateSample(
    labId: number,
    now: number,
    options: { seed?: Buffer } = {},
  ): {
    sampleId: string;
    eligiblePassCount: number;
    requiredSampleCount: number;
    selected: { submissionId: string; constraintId: string }[];
  } {
    if (!Number.isSafeInteger(labId) || labId < 1 || !Number.isSafeInteger(now))
      throw new WorkflowError("invalid-input");
    return this.write(() => {
      const existing = this.one<{
        sample_id: string;
        eligible_pass_count: number;
        required_sample_count: number;
      }>(
        "SELECT sample_id, eligible_pass_count, required_sample_count FROM human_gate_labs WHERE lab_id=? AND state IN ('frozen','published')",
        labId,
      );
      if (existing) {
        return {
          sampleId: existing.sample_id,
          eligiblePassCount: existing.eligible_pass_count,
          requiredSampleCount: existing.required_sample_count,
          selected: this.all<{ submission_id: string; constraint_id: string }>(
            "SELECT submission_id, constraint_id FROM human_gate_samples WHERE lab_id=? ORDER BY submission_id, constraint_id",
            labId,
          ).map((row) => ({
            submissionId: row.submission_id,
            constraintId: row.constraint_id,
          })),
        };
      }
      const deadline = this.one<{ deadline: string }>(
        "SELECT deadline FROM labs WHERE id=?",
        labId,
      );
      if (!deadline) throw new Problem("not-found");
      if (now < Date.parse(deadline.deadline))
        throw new WorkflowError("deadline-passed");
      const incomplete = this.one(
        `SELECT 1 FROM counted_heads h JOIN submissions s ON s.id=h.submission_id LEFT JOIN jobs j ON j.submission_id=s.id
         WHERE s.lab_id=? AND (j.id IS NULL OR j.state <> 'completed' OR s.judge_status IS NULL OR s.checker_status NOT IN ('complete','not_required') OR (s.judge_status='AC' AND (s.review_initialized<>1 OR NOT EXISTS (SELECT 1 FROM verdict_sets v WHERE v.submission_id=s.id)))) LIMIT 1`,
        labId,
      );
      if (incomplete) throw new Problem("reviews-pending");
      const candidates = this.all<{
        counted_id: number;
        submission_id: string;
        constraint_id: string;
      }>(
        `SELECT s.counted_id, v.submission_id, v.constraint_id FROM counted_heads h JOIN submissions s ON s.id=h.submission_id JOIN verdict_sets vs ON vs.submission_id=s.id JOIN verdicts v ON v.submission_id=s.id
         WHERE s.lab_id=? AND s.judge_status='AC' AND s.checker_status='complete' AND s.review_initialized=1 AND v.verdict='pass'
         ORDER BY v.submission_id, v.constraint_id`,
        labId,
      );
      const seed = options.seed ?? randomBytes(32);
      if (!Buffer.isBuffer(seed) || seed.length < 16)
        throw new WorkflowError("invalid-input");
      const requiredSampleCount = Math.ceil(candidates.length / 10);
      const values = [...candidates];
      let counter = 0;
      const nextIndex = (bound: number) => {
        const limit = Math.floor(0x1_0000_0000 / bound) * bound;
        for (;;) {
          const value = createHash("sha256")
            .update(seed)
            .update(String(counter++))
            .digest()
            .readUInt32BE(0);
          if (value < limit) return value % bound;
        }
      };
      for (let index = 0; index < requiredSampleCount; index++) {
        const selectedIndex = index + nextIndex(values.length - index);
        [values[index], values[selectedIndex]] = [
          values[selectedIndex]!,
          values[index]!,
        ];
      }
      const selected = values.slice(0, requiredSampleCount);
      const sampleId = randomUUID();
      const fingerprint = createHash("sha256")
        .update(
          candidates
            .map((row) => `${row.submission_id}:${row.constraint_id}`)
            .join("\n"),
        )
        .digest("hex");
      this.db
        .prepare(
          "INSERT INTO human_gate_labs(lab_id,state,policy_version,eligible_pass_count,required_sample_count,verdict_set_fingerprint,sample_seed_digest,sample_id,sample_seed,sampled_at,frozen_at) VALUES (?, 'frozen', 'pa4-v1', ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          labId,
          candidates.length,
          requiredSampleCount,
          fingerprint,
          createHash("sha256").update(seed).digest("hex"),
          sampleId,
          seed,
          now,
          now,
        );
      for (const row of selected)
        this.db
          .prepare(
            "INSERT INTO human_gate_samples(lab_id,counted_id,submission_id,constraint_id,selected_at) VALUES (?,?,?,?,?)",
          )
          .run(
            labId,
            row.counted_id,
            row.submission_id,
            row.constraint_id,
            now,
          );
      this.db
        .prepare(
          `UPDATE review_obligations
           SET classification = 'sampled_pass'
           WHERE state = 'active' AND classification = 'legacy_all'
             AND EXISTS (
               SELECT 1 FROM human_gate_samples sample
               WHERE sample.lab_id = ?
                 AND sample.submission_id = review_obligations.submission_id
                 AND sample.constraint_id = review_obligations.constraint_id
             )`,
        )
        .run(labId);
      this.db
        .prepare(
          `UPDATE review_obligations
           SET state = 'invalidated', invalidated_at = ?
           WHERE state = 'active' AND classification = 'legacy_all'
             AND EXISTS (
               SELECT 1 FROM submissions s
               JOIN counted_heads h ON h.submission_id = s.id
               WHERE s.id = review_obligations.submission_id AND s.lab_id = ?
             )`,
        )
        .run(now, labId);
      const persisted = selected
        .map((row) => ({
          submissionId: row.submission_id,
          constraintId: row.constraint_id,
        }))
        .sort((left, right) =>
          `${left.submissionId}:${left.constraintId}`.localeCompare(
            `${right.submissionId}:${right.constraintId}`,
          ),
        );
      return {
        sampleId,
        eligiblePassCount: candidates.length,
        requiredSampleCount,
        selected: persisted,
      };
    });
  }

  private write<T>(action: () => T): T {
    try {
      this.db.exec("BEGIN IMMEDIATE");
      const result = action();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      if (
        error instanceof Error &&
        "errcode" in error &&
        (error.errcode === 5 || error.errcode === 6)
      )
        throw new Problem("publication-unavailable");
      throw error;
    }
  }

  private role(actor: Principal, role: Principal["role"]): void {
    if (actor.role !== role) throw new Problem("forbidden");
  }

  private ownedClass(actor: Principal, classId: number): void {
    this.role(actor, "ta");
    if (
      !this.one(
        "SELECT 1 FROM ta_classes WHERE ta_id = ? AND class_id = ?",
        actor.id,
        classId,
      )
    )
      throw new Problem("not-found");
  }

  private requireOwnedLab(actor: Principal, labId: number): void {
    this.role(actor, "ta");
    if (
      !this.one(
        "SELECT 1 FROM labs l JOIN ta_classes t ON t.class_id = l.class_id WHERE l.id = ? AND t.ta_id = ?",
        labId,
        actor.id,
      )
    )
      throw new Problem("not-found");
  }

  // Trusted bootstrap only; HTTP authentication/credential storage belongs to the API adapter.
  provisionUser(principal: Principal): void {
    if (
      !principal.id ||
      principal.id.length > 200 ||
      !["admin", "ta", "student"].includes(principal.role)
    )
      throw new WorkflowError("invalid-input");
    this.db
      .prepare(
        "INSERT INTO users (id, role) VALUES (?, ?) ON CONFLICT (id) DO NOTHING",
      )
      .run(principal.id, principal.role);
    if (
      this.one<{ role: string }>(
        "SELECT role FROM users WHERE id = ?",
        principal.id,
      )?.role !== principal.role
    )
      throw new WorkflowError("invalid-input");
  }

  createClass(actor: Principal, name: string): number {
    this.role(actor, "admin");
    if (!name.trim() || name.length > 200)
      throw new WorkflowError("invalid-input");
    return Number(
      this.db
        .prepare(
          "INSERT INTO classes (id, name) SELECT COALESCE(MAX(id), 0) + 1, ? FROM (SELECT id FROM classes UNION SELECT class_id AS id FROM labs UNION SELECT class_id AS id FROM ta_classes)",
        )
        .run(name).lastInsertRowid,
    );
  }

  assignTa(actor: Principal, classId: number, taId: string): void {
    this.role(actor, "admin");
    if (
      !this.one("SELECT 1 FROM classes WHERE id = ?", classId) ||
      !this.one("SELECT 1 FROM users WHERE id = ? AND role = 'ta'", taId)
    )
      throw new Problem("not-found");
    this.db
      .prepare("INSERT OR IGNORE INTO ta_classes VALUES (?, ?)")
      .run(taId, classId);
  }

  enrollStudent(actor: Principal, classId: number, studentId: string): void {
    this.write(() => {
      if (actor.role !== "admin") this.ownedClass(actor, classId);
      if (
        !this.one("SELECT 1 FROM classes WHERE id = ?", classId) ||
        !this.one(
          "SELECT 1 FROM users WHERE id = ? AND role = 'student'",
          studentId,
        )
      )
        throw new Problem("not-found");
      this.db
        .prepare("INSERT OR IGNORE INTO enrollments VALUES (?, ?)")
        .run(classId, studentId);
    });
  }

  createLab(
    actor: Principal,
    input: {
      classId: number;
      statement: string;
      deadline: string;
      tests: LabTest[];
      constraints: Constraint[];
      cpuMs?: number;
      memoryMb?: number;
    },
  ): number {
    return this.write(() => {
      this.ownedClass(actor, input.classId);
      const cpuMs = input.cpuMs ?? 1000;
      const memoryMb = input.memoryMb ?? 256;
      if (
        !input.statement.trim() ||
        !Number.isFinite(Date.parse(input.deadline)) ||
        new Date(input.deadline).toISOString() !== input.deadline ||
        !input.tests.length ||
        input.tests.length > 100 ||
        !input.constraints.length ||
        input.constraints.length > 100 ||
        !Number.isInteger(cpuMs) ||
        cpuMs < 1000 ||
        cpuMs > 5000 ||
        !Number.isInteger(memoryMb) ||
        memoryMb < 64 ||
        memoryMb > 512 ||
        new Set(input.constraints.map((c) => c.id)).size !==
          input.constraints.length ||
        input.constraints.some(
          (c) =>
            !c.id ||
            !c.text.trim() ||
            !Number.isInteger(c.deductionTenths) ||
            c.deductionTenths < 0 ||
            c.deductionTenths > 100,
        ) ||
        input.tests.some(
          (test) =>
            typeof test.input !== "string" ||
            typeof test.expectedOutput !== "string",
        )
      )
        throw new WorkflowError("invalid-input");
      const labId = Number(
        this.db
          .prepare(
            "INSERT INTO labs (class_id, deadline, publication_policy) VALUES (?, ?, 'human_gate_v1')",
          )
          .run(input.classId, input.deadline).lastInsertRowid,
      );
      this.db
        .prepare(
          "INSERT INTO lab_details VALUES (?, ?, ?, ?, ?, 16, 1048576, 10000)",
        )
        .run(labId, input.statement, cpuMs, cpuMs * 3, memoryMb);
      input.constraints.forEach((c, i) =>
        this.db
          .prepare("INSERT INTO lab_constraints VALUES (?, ?, ?, ?, ?)")
          .run(labId, c.id, c.text, c.deductionTenths, i),
      );
      input.tests.forEach((test, i) =>
        this.db
          .prepare("INSERT INTO lab_tests VALUES (?, ?, ?, ?)")
          .run(labId, i, test.input, test.expectedOutput),
      );
      return labId;
    });
  }

  getLabForTa(
    actor: Principal,
    labId: number,
  ): { labId: number; classId: number; statement: string } {
    this.requireOwnedLab(actor, labId);
    const lab = this.one<{ labId: number; classId: number; statement: string }>(
      "SELECT l.id AS labId, l.class_id AS classId, d.statement FROM labs l JOIN lab_details d ON d.lab_id = l.id WHERE l.id = ?",
      labId,
    );
    if (!lab) throw new Problem("not-found");
    return lab;
  }

  listClasses(actor: Principal) {
    if (actor.role === "admin")
      return this.all<{ id: number; name: string }>(
        "SELECT id,name FROM classes ORDER BY id",
      );
    if (actor.role === "ta")
      return this.all<{ id: number; name: string }>(
        "SELECT c.id,c.name FROM classes c JOIN ta_classes t ON t.class_id=c.id WHERE t.ta_id=? ORDER BY c.id",
        actor.id,
      );
    return this.all<{ id: number; name: string }>(
      "SELECT c.id,c.name FROM classes c JOIN enrollments e ON e.class_id=c.id WHERE e.student_id=? ORDER BY c.id",
      actor.id,
    );
  }

  getClass(actor: Principal, classId: number) {
    const row = this.one<{ id: number; name: string }>(
      `SELECT c.id,c.name FROM classes c WHERE c.id=? AND (
        ?='admin' OR (?='ta' AND EXISTS(SELECT 1 FROM ta_classes t WHERE t.class_id=c.id AND t.ta_id=?))
        OR (?='student' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.class_id=c.id AND e.student_id=?)))`,
      classId,
      actor.role,
      actor.role,
      actor.id,
      actor.role,
      actor.id,
    );
    if (!row) throw new Problem("not-found");
    return row;
  }

  renameClass(actor: Principal, classId: number, name: string): void {
    this.role(actor, "admin");
    if (!name.trim() || name.length > 200)
      throw new WorkflowError("invalid-input");
    if (
      !this.db
        .prepare("UPDATE classes SET name=? WHERE id=?")
        .run(name, classId).changes
    )
      throw new Problem("not-found");
  }

  listMembers(actor: Principal, classId: number) {
    if (actor.role !== "admin") this.ownedClass(actor, classId);
    if (!this.one("SELECT 1 FROM classes WHERE id=?", classId))
      throw new Problem("not-found");
    return this.all<{ id: string; role: string; membership: string }>(
      `SELECT u.id,u.role,'ta' AS membership FROM ta_classes t JOIN users u ON u.id=t.ta_id WHERE t.class_id=?
       UNION ALL SELECT u.id,u.role,'student' FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.class_id=?
       ORDER BY role,id`,
      classId,
      classId,
    );
  }

  removeStudent(actor: Principal, classId: number, studentId: string): void {
    this.write(() => {
      if (actor.role !== "admin") this.ownedClass(actor, classId);
      if (
        !this.db
          .prepare("DELETE FROM enrollments WHERE class_id=? AND student_id=?")
          .run(classId, studentId).changes
      )
        throw new Problem("not-found");
    });
  }

  listLabs(actor: Principal) {
    const rows = this.all<{
      labId: number;
      classId: number;
      deadline: string;
      statement: string;
      published: number;
    }>(
      `SELECT l.id AS labId,l.class_id AS classId,l.deadline,d.statement,EXISTS(SELECT 1 FROM publications p WHERE p.lab_id=l.id) AS published
       FROM labs l JOIN lab_details d ON d.lab_id=l.id
       WHERE (?='admin') OR (?='ta' AND EXISTS(SELECT 1 FROM ta_classes t WHERE t.class_id=l.class_id AND t.ta_id=?))
          OR (?='student' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.class_id=l.class_id AND e.student_id=?))
       ORDER BY l.id`,
      actor.role,
      actor.role,
      actor.id,
      actor.role,
      actor.id,
    );
    return rows.map(({ published, ...row }) => ({
      ...row,
      published: Boolean(published),
    }));
  }

  getLab(actor: Principal, labId: number) {
    const lab = this.getClassForLab(actor, labId);
    const details = this.one<{
      statement: string;
      cpuMs: number;
      wallMs: number;
      memoryMb: number;
    }>(
      "SELECT statement,cpu_ms AS cpuMs,wall_ms AS wallMs,memory_mb AS memoryMb FROM lab_details WHERE lab_id=?",
      labId,
    )!;
    const constraints = this.all<{
      id: string;
      text: string;
      deductionTenths: number;
    }>(
      "SELECT constraint_id AS id,text,deduction_tenths AS deductionTenths FROM lab_constraints WHERE lab_id=? ORDER BY position",
      labId,
    );
    return {
      labId,
      classId: lab.classId,
      deadline: lab.deadline,
      ...details,
      constraints,
    };
  }

  private getClassForLab(
    actor: Principal,
    labId: number,
  ): { classId: number; deadline: string } {
    const row = this.one<{ classId: number; deadline: string }>(
      `SELECT l.class_id AS classId,l.deadline FROM labs l WHERE l.id=? AND (
       ?='admin' OR (?='ta' AND EXISTS(SELECT 1 FROM ta_classes t WHERE t.class_id=l.class_id AND t.ta_id=?))
       OR (?='student' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.class_id=l.class_id AND e.student_id=?)))`,
      labId,
      actor.role,
      actor.role,
      actor.id,
      actor.role,
      actor.id,
    );
    if (!row) throw new Problem("not-found");
    return row;
  }

  listSubmissions(
    actor: Principal,
    labId: number,
    limit: number,
    offset: number,
  ) {
    const lab = this.getClassForLab(actor, labId);
    const rows = this.all<{
      submissionId: string;
      studentId: string;
      status: string;
      judgeVerdict: JudgeVerdict | null;
      createdAt: number;
      checkerStatus?: string;
      modelQuotaBlocked?: number;
      availableAt?: number;
      failureCode?: string | null;
    }>(
      `SELECT s.id AS submissionId,s.student_id AS studentId,j.state AS status,s.judge_status AS judgeVerdict,s.received_at AS createdAt
       ${
         actor.role === "ta"
           ? `,s.checker_status AS checkerStatus,j.available_at AS availableAt,j.last_error_code AS failureCode,
        EXISTS (SELECT 1 FROM verdicts v WHERE v.submission_id=s.id AND v.origin='guardrail' AND v.verdict='unsure'
          AND v.reason IN ('rate_limit','quota','budget','daily_tokens','daily_requests','lab_budget','quota_wait_exhausted','quota_deadline')) AS modelQuotaBlocked`
           : ""
       }
       FROM submissions s JOIN jobs j ON j.submission_id=s.id WHERE s.lab_id=?
       ${actor.role === "student" ? "AND s.student_id=?" : ""} ORDER BY s.received_at DESC,s.id DESC LIMIT ? OFFSET ?`,
      ...(actor.role === "student"
        ? [labId, actor.id, limit, offset]
        : [labId, limit, offset]),
    );
    return {
      labId,
      classId: lab.classId,
      ...(actor.role === "ta" && {
        totals: this.one<{ total: number; completed: number; failed: number }>(
          `SELECT count(*) AS total,count(*) FILTER (WHERE j.state='completed') AS completed,count(*) FILTER (WHERE j.state='failed') AS failed
         FROM submissions s JOIN jobs j ON j.submission_id=s.id WHERE s.lab_id=?`,
          labId,
        ),
      }),
      items: rows.map(({ availableAt, ...row }) => ({
        ...row,
        ...(row.status === "retry_wait" &&
          availableAt !== undefined && {
            waitingUntil: new Date(availableAt).toISOString(),
          }),
        createdAt: new Date(row.createdAt).toISOString(),
      })),
    };
  }

  retryFailedSubmission(actor: Principal, id: string, now: number): void {
    this.write(() => {
      const { labId } = this.getSubmissionForTa(actor, id);
      const result = this.db
        .prepare(
          `UPDATE jobs
        SET state='queued',available_at=?,max_attempts=MAX(max_attempts,attempt_count+1),
           manual_retry_at=?,manual_retry_by=?
        WHERE submission_id=? AND state='failed' AND manual_retry_at IS NULL AND attempt_count<10
          AND EXISTS (SELECT 1 FROM counted_heads h WHERE h.submission_id=?)
          AND NOT EXISTS (SELECT 1 FROM publications WHERE lab_id=?)
          AND NOT EXISTS (SELECT 1 FROM human_gate_labs WHERE lab_id=? AND state<>'open')
          AND NOT EXISTS (SELECT 1 FROM verdict_sets WHERE submission_id=?)
          AND NOT EXISTS (SELECT 1 FROM attempt_safety WHERE job_id=jobs.id AND cleanup='quarantined')
          AND NOT EXISTS (SELECT 1 FROM model_dispatches d JOIN attempts a ON a.id=d.attempt_id
            WHERE a.job_id=jobs.id AND d.reservation_id IS NOT NULL)`,
        )
        .run(now, now, actor.id, id, id, labId, labId, id);
      if (result.changes !== 1)
        throw new Problem(
          "workflow-conflict",
          undefined,
          "Only an eligible failed job can be retried once before the review is frozen.",
        );
    });
  }

  getSubmissionForTa(actor: Principal, submissionId: string) {
    this.role(actor, "ta");
    const row = this.one<{
      submissionId: string;
      labId: number;
      studentId: string;
      source: string;
      judgeVerdict: JudgeVerdict | null;
      checkerStatus: string;
      jobState: string;
      testResults: string;
    }>(
      `SELECT s.id AS submissionId,s.lab_id AS labId,s.student_id AS studentId,s.source,s.judge_status AS judgeVerdict,s.checker_status AS checkerStatus,j.state AS jobState,s.test_results AS testResults
       FROM submissions s JOIN jobs j ON j.submission_id=s.id JOIN labs l ON l.id=s.lab_id JOIN ta_classes t ON t.class_id=l.class_id AND t.ta_id=? WHERE s.id=?`,
      actor.id,
      submissionId,
    );
    if (!row) throw new Problem("not-found");
    return {
      ...row,
      testResults: JSON.parse(row.testResults) as JudgeVerdict[],
    };
  }

  getAllVerdicts(actor: Principal, labId: number) {
    this.requireOwnedLab(actor, labId);
    return {
      items: this.all<{
        submissionId: string;
        constraintId: string;
        verdict: string;
        evidence: string;
        reason: string | null;
      }>(
        `SELECT v.submission_id AS submissionId,v.constraint_id AS constraintId,v.verdict,v.evidence,v.reason FROM verdicts v JOIN submissions s ON s.id=v.submission_id JOIN counted_heads h ON h.submission_id=s.id WHERE s.lab_id=? ORDER BY v.submission_id,v.constraint_id`,
        labId,
      ).map((row) => ({
        ...row,
        evidence: JSON.parse(row.evidence) as EvidenceLine[],
      })),
    };
  }

  humanGateSummary(actor: Principal, labId: number) {
    this.requireOwnedLab(actor, labId);
    const counts = this.one<{
      originalVerdictCount: number;
      passCount: number;
      violationCount: number;
      unsureCount: number;
    }>(
      `SELECT COUNT(*) AS originalVerdictCount,COUNT(*) FILTER(WHERE v.verdict='pass') AS passCount,COUNT(*) FILTER(WHERE v.verdict='violation') AS violationCount,COUNT(*) FILTER(WHERE v.verdict='unsure') AS unsureCount FROM verdicts v JOIN submissions s ON s.id=v.submission_id JOIN counted_heads h ON h.submission_id=s.id WHERE s.lab_id=?`,
      labId,
    )!;
    const gate = this.one<{
      state: string;
      eligible: number | null;
      requiredSample: number | null;
    }>(
      "SELECT state,eligible_pass_count AS eligible,required_sample_count AS requiredSample FROM human_gate_labs WHERE lab_id=?",
      labId,
    );
    const reviews = this.one<{ required: number; completed: number }>(
      `SELECT COUNT(*) AS required,COUNT(*) FILTER(WHERE r.decision IS NOT NULL) AS completed FROM review_obligations o JOIN reviews r ON r.id=o.review_id JOIN submissions s ON s.id=o.submission_id JOIN counted_heads h ON h.submission_id=s.id WHERE o.state='active' AND s.lab_id=?`,
      labId,
    )!;
    const pendingProcessing = Boolean(
      this.one(
        "SELECT 1 FROM counted_heads h JOIN submissions s ON s.id=h.submission_id LEFT JOIN jobs j ON j.submission_id=s.id WHERE s.lab_id=? AND (j.state<>'completed' OR s.checker_status NOT IN ('complete','not_required')) LIMIT 1",
        labId,
      ),
    );
    const sampledPassCount = this.one<{ count: number }>(
      "SELECT COUNT(*) AS count FROM human_gate_samples WHERE lab_id=?",
      labId,
    )!.count;
    const blockingReasons = [
      ...(pendingProcessing ? ["processing-pending"] : []),
      ...(reviews.required > reviews.completed ? ["reviews-pending"] : []),
    ];
    return {
      state: gate?.state ?? "open",
      frozen: Boolean(gate),
      originalVerdictCount: counts.originalVerdictCount,
      eligiblePopulationSize: gate?.eligible ?? counts.passCount,
      passCount: counts.passCount,
      violationCount: counts.violationCount,
      unsureCount: counts.unsureCount,
      requiredSampledPassCount:
        gate?.requiredSample ?? Math.ceil(counts.passCount / 10),
      sampledPassCount,
      nonSampledPassCount: Math.max(0, counts.passCount - sampledPassCount),
      requiredReviewCount: reviews.required,
      completedReviewCount: reviews.completed,
      pendingReviewCount: reviews.required - reviews.completed,
      blockingReasons,
      publicationReady: Boolean(gate) && blockingReasons.length === 0,
    };
  }

  quotaSummary(actor: Principal, labId: number) {
    this.requireOwnedLab(actor, labId);
    return {
      items: this.all<{
        provider: string;
        maxCalls: number;
        maxTokens: number;
        maxCostMicrousd: number;
        calls: number;
        tokens: number;
        costMicrousd: number;
      }>(
        `SELECT p.provider,p.max_calls AS maxCalls,p.max_tokens AS maxTokens,p.max_cost AS maxCostMicrousd,
          COUNT(r.id) AS calls,COALESCE(SUM(COALESCE(r.usage_tokens,r.reserved_tokens)),0) AS tokens,COALESCE(SUM(COALESCE(r.usage_cost,r.reserved_cost)),0) AS costMicrousd
         FROM quota_policies p LEFT JOIN quota_reservations r ON r.lab_id=p.lab_id AND r.provider=p.provider
         WHERE p.lab_id=? GROUP BY p.provider ORDER BY p.provider`,
        labId,
      ).map((row) => ({
        ...row,
        exhausted:
          row.calls >= row.maxCalls ||
          row.tokens >= row.maxTokens ||
          row.costMicrousd > row.maxCostMicrousd,
      })),
    };
  }

  listAccounts(actor: Principal) {
    this.role(actor, "admin");
    return this.all<{
      id: string;
      role: string;
      username: string | null;
      displayName: string | null;
      status: string | null;
      demo: number | null;
    }>(
      "SELECT u.id,u.role,c.username,c.display_name AS displayName,c.status,c.is_demo AS demo FROM users u LEFT JOIN account_credentials c ON c.user_id=u.id ORDER BY u.id",
    ).map((row) => ({ ...row, demo: Boolean(row.demo) }));
  }

  updateAccount(
    actor: Principal,
    userId: string,
    input: {
      role?: Principal["role"];
      displayName?: string;
      disabled?: boolean;
    },
    now: number,
  ): void {
    this.write(() => {
      this.role(actor, "admin");
      if (input.role && !["ta", "student"].includes(input.role))
        throw new WorkflowError("invalid-input");
      if (
        input.displayName !== undefined &&
        (!input.displayName.trim() || input.displayName.length > 120)
      )
        throw new WorkflowError("invalid-input");
      if (!this.one("SELECT 1 FROM users WHERE id=?", userId))
        throw new Problem("not-found");
      if (input.role)
        this.db
          .prepare("UPDATE users SET role=? WHERE id=?")
          .run(input.role, userId);
      if (input.displayName !== undefined)
        this.db
          .prepare(
            "UPDATE account_credentials SET display_name=?,changed_at=? WHERE user_id=?",
          )
          .run(input.displayName, now, userId);
      if (input.disabled !== undefined)
        this.db
          .prepare(
            "UPDATE account_credentials SET status=?,changed_at=? WHERE user_id=?",
          )
          .run(input.disabled ? "disabled" : "active", now, userId);
    });
  }

  submit(
    actor: Principal,
    labId: number,
    input: { source: string; idempotencyKey?: string },
    now: number,
  ): SubmissionReceipt {
    return this.write(() => {
      this.role(actor, "student");
      const lab = this.one<{ deadline: string }>(
        "SELECT l.deadline FROM labs l JOIN enrollments e ON e.class_id = l.class_id JOIN lab_details d ON d.lab_id = l.id WHERE l.id = ? AND e.student_id = ?",
        labId,
        actor.id,
      );
      if (!lab) throw new Problem("not-found");
      if (
        typeof input.source !== "string" ||
        !input.source.length ||
        Buffer.byteLength(input.source, "utf8") > 65536 ||
        !Number.isSafeInteger(now) ||
        (input.idempotencyKey !== undefined &&
          !/^[\x21-\x7e]{1,200}$/.test(input.idempotencyKey))
      )
        throw new WorkflowError("invalid-input");
      const hash = createHash("sha256").update(input.source).digest("hex");
      if (input.idempotencyKey !== undefined) {
        const previous = this.one<{ request_hash: string; receipt: string }>(
          "SELECT request_hash, receipt FROM submission_requests WHERE student_id = ? AND lab_id = ? AND idempotency_key = ?",
          actor.id,
          labId,
          input.idempotencyKey,
        );
        if (previous) {
          if (previous.request_hash !== hash)
            throw new WorkflowError("idempotency-conflict");
          return JSON.parse(previous.receipt) as SubmissionReceipt;
        }
      }
      if (now >= Date.parse(lab.deadline))
        throw new WorkflowError("deadline-passed");
      if (
        this.one(
          "SELECT 1 FROM human_gate_labs WHERE lab_id=? AND state IN ('frozen','published')",
          labId,
        )
      )
        throw new WorkflowError("human-gate-frozen");
      if (this.one("SELECT 1 FROM publications WHERE lab_id = ?", labId))
        throw new WorkflowError("already-published");
      this.assertSubmissionCapacity(actor.id, labId);
      let counted = this.one<{ id: number }>(
        "SELECT id FROM counted_submissions WHERE lab_id = ? AND student_id = ?",
        labId,
        actor.id,
      );
      counted ??= {
        id: Number(
          this.db
            .prepare(
              "INSERT INTO counted_submissions (lab_id, student_id, judge_status, score_tenths) VALUES (?, ?, 'queued', 0)",
            )
            .run(labId, actor.id).lastInsertRowid,
        ),
      };
      const sequence = this.one<{ n: number }>(
        "SELECT COALESCE(MAX(sequence), 0) + 1 AS n FROM submissions WHERE lab_id = ? AND student_id = ?",
        labId,
        actor.id,
      )!.n;
      const id = randomUUID();
      this.db
        .prepare(
          "INSERT INTO submissions (id, lab_id, student_id, counted_id, sequence, source, source_hash, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          id,
          labId,
          actor.id,
          counted.id,
          sequence,
          input.source,
          hash,
          now,
        );
      this.db
        .prepare(
          "INSERT INTO counted_heads VALUES (?, ?) ON CONFLICT (counted_id) DO UPDATE SET submission_id = excluded.submission_id",
        )
        .run(counted.id, id);
      this.db
        .prepare(
          "UPDATE counted_submissions SET judge_status = 'queued', score_tenths = 0 WHERE id = ?",
        )
        .run(counted.id);
      this.db
        .prepare("DELETE FROM review_items WHERE submission_id = ?")
        .run(counted.id);
      this.db
        .prepare(
          "INSERT INTO jobs (id, submission_id, state, available_at) VALUES (?, ?, 'queued', ?)",
        )
        .run(randomUUID(), id, now);
      const receipt: SubmissionReceipt = {
        submissionId: id,
        status: "queued",
        createdAt: new Date(now).toISOString(),
      };
      if (input.idempotencyKey !== undefined)
        this.db
          .prepare("INSERT INTO submission_requests VALUES (?, ?, ?, ?, ?, ?)")
          .run(
            actor.id,
            labId,
            input.idempotencyKey,
            hash,
            id,
            JSON.stringify(receipt),
          );
      return receipt;
    });
  }

  private assertSubmissionCapacity(studentId: string, labId: number): void {
    // Called inside the admission transaction, after receipt replay and before any write.
    const pending = this.one<{ total: number; lab: number; student: number }>(
      `SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE s.lab_id = ?) AS lab,
        COUNT(*) FILTER (WHERE s.student_id = ?) AS student
       FROM jobs j JOIN submissions s ON s.id = j.submission_id
       WHERE j.state IN ('queued','leased','retry_wait')`,
      labId,
      studentId,
    )!;
    if (pending.student >= 8 || pending.lab >= 128 || pending.total >= 512)
      throw new Problem("submission-capacity");
  }

  startSandboxAttempt(claim: Claim, now: number): void {
    new AttemptPersistence(this.db).start(claim, now);
  }
  recordAttemptCleanup(
    claim: Claim,
    confirmed: boolean,
    retryable: boolean,
    code: string,
    now: number,
  ): void {
    new AttemptPersistence(this.db).cleanup(
      claim,
      confirmed,
      retryable,
      code,
      now,
    );
  }
  listQuarantinedAttempts() {
    return new AttemptPersistence(this.db).list();
  }
  reconcileAttemptCleanup(
    attemptId: string,
    input: { confirmed: boolean; operator: string; now: number },
  ): void {
    new AttemptPersistence(this.db).reconcile(attemptId, input);
  }
  recordAttemptMetadata(
    claim: Claim,
    input: {
      policyVersion: string;
      sourceHash: string;
      snapshotVersion: number;
    },
    now: number,
  ): void {
    new AttemptPersistence(this.db).metadata(claim, input, now);
  }
  setTrustedIdentities(
    actor: Principal,
    userId: string,
    values: readonly string[],
  ): void {
    this.role(actor, "admin");
    if (
      values.length > 31 ||
      values.some((v) => typeof v !== "string" || !v.length || v.length > 200)
    )
      throw new WorkflowError("invalid-input");
    this.write(() => {
      this.db
        .prepare("DELETE FROM trusted_identity_values WHERE user_id=?")
        .run(userId);
      for (const value of new Set(values))
        this.db
          .prepare("INSERT INTO trusted_identity_values VALUES (?,?)")
          .run(userId, value);
    });
  }
  getRedactionContext(claim: Claim): string[] {
    const row = this.one<{ student_id: string }>(
      "SELECT student_id FROM submissions WHERE id=?",
      claim.submissionId,
    );
    if (!row) return [];
    return [
      ...new Set([
        row.student_id,
        ...this.all<{ value: string }>(
          "SELECT value FROM trusted_identity_values WHERE user_id=?",
          row.student_id,
        ).map((r) => r.value),
      ]),
    ];
  }
  private snapshot(submissionId: string): {
    statement: string;
    tests: LabTest[];
    constraints: Constraint[];
    limits: Limits;
  } {
    const row = this.one<{ payload: string }>(
      "SELECT payload FROM submission_snapshots WHERE submission_id=?",
      submissionId,
    );
    if (!row) throw new WorkflowError("invalid-input");
    return JSON.parse(row.payload) as {
      statement: string;
      tests: LabTest[];
      constraints: Constraint[];
      limits: Limits;
    };
  }
  private recoverExpired(now: number): void {
    this.db
      .prepare(
        "UPDATE attempt_safety SET cleanup='quarantined',reason='worker_lost' WHERE cleanup='pending' AND job_id IN (SELECT id FROM jobs WHERE state='leased' AND lease_expires_at<=?)",
      )
      .run(now);
    this.db
      .prepare(
        "UPDATE attempts SET outcome = 'lease_expired', finished_at = ? WHERE outcome = 'active' AND job_id IN (SELECT id FROM jobs WHERE state = 'leased' AND lease_expires_at <= ?)",
      )
      .run(now, now);
    this.db
      .prepare(
        "UPDATE jobs SET state = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'queued' END, available_at = ?, lease_token = NULL, lease_owner = NULL, lease_expires_at = NULL, last_error_code = 'lease_expired' WHERE state = 'leased' AND lease_expires_at <= ?",
      )
      .run(now, now);
  }

  claimJob(
    workerId: string,
    options: {
      now: number;
      leaseMs: number;
      preferModel?: boolean;
      groqQuotaAccount?: string;
    },
  ): Claim | null {
    const { now, leaseMs } = options;
    if (
      !workerId ||
      workerId.length > 200 ||
      !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(leaseMs) ||
      leaseMs < 100 ||
      leaseMs > 3_600_000
    )
      throw new WorkflowError("invalid-input");
    return this.write(() => {
      this.recoverExpired(now);
      const job = this.one<JobRow>(
        `SELECT * FROM jobs WHERE state IN ('queued','retry_wait') AND (available_at <= ? OR
          (state='retry_wait' AND last_error_code='model_quota_wait' AND deferred_groq_account<>?))
        AND attempt_count < max_attempts
        AND NOT EXISTS (SELECT 1 FROM attempt_safety safe WHERE safe.job_id=jobs.id AND safe.cleanup='quarantined')
        ORDER BY (COALESCE(last_error_code,'')='model_quota_wait')<>?, available_at, id LIMIT 1`,
        now,
        options.groqQuotaAccount ?? null,
        Number(options.preferModel ?? false),
      );
      if (!job) return null;
      const leaseToken = randomUUID();
      const attemptId = randomUUID();
      const attemptNumber = this.one<{ next: number }>(
        "SELECT COALESCE(MAX(number),0)+1 AS next FROM attempts WHERE job_id=?",
        job.id,
      )!.next;
      this.db
        .prepare(
          "UPDATE jobs SET state = 'leased', attempt_count = attempt_count+1, lease_token = ?, lease_owner = ?, lease_expires_at = ? WHERE id = ?",
        )
        .run(leaseToken, workerId, now + leaseMs, job.id);
      this.db
        .prepare(
          "INSERT INTO attempts (id, job_id, number, lease_token, worker_id, started_at, outcome) VALUES (?, ?, ?, ?, ?, ?, 'active')",
        )
        .run(attemptId, job.id, attemptNumber, leaseToken, workerId, now);
      const submission = this.submission(job.submission_id);
      if (submission.judge_status === null && this.current(submission))
        this.db
          .prepare(
            "UPDATE counted_submissions SET judge_status = 'running' WHERE id = ?",
          )
          .run(submission.counted_id);
      const frozen = this.snapshot(submission.id);
      const modelDeferred = this.one<{ finished_at: number }>(
        "SELECT finished_at FROM attempts WHERE job_id=? AND error_code='model_quota_wait' ORDER BY number DESC LIMIT 1",
        job.id,
      );
      return {
        jobId: job.id,
        submissionId: submission.id,
        labId: submission.lab_id,
        attemptId,
        attemptNumber,
        ...(modelDeferred && {
          modelWaitDeadline: submission.received_at + maxModelWaitMs,
          ...(job.last_error_code === "model_quota_wait" && {
            modelWaitStartedAt: modelDeferred.finished_at,
          }),
        }),
        leaseToken,
        leaseExpiresAt: now + leaseMs,
        source: submission.source,
        statement: frozen.statement,
        snapshotVersion: Number(
          this.one<{ version: number }>(
            "SELECT version FROM submission_snapshots WHERE submission_id=?",
            submission.id,
          )!.version,
        ),
        previousCleanupConfirmed: !!this.one(
          "SELECT 1 FROM attempt_safety WHERE job_id=? AND cleanup='confirmed'",
          job.id,
        ),
        tests: frozen.tests,
        constraints: frozen.constraints,
        limits: frozen.limits,
        judgeResult:
          submission.judge_status === null
            ? null
            : {
                judgeStatus: submission.judge_status,
                tests: JSON.parse(submission.test_results) as JudgeVerdict[],
              },
      };
    });
  }

  renewLease(claim: Claim, now: number, leaseMs: number): boolean {
    if (
      !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(leaseMs) ||
      leaseMs < 100 ||
      leaseMs > 3_600_000
    )
      throw new WorkflowError("invalid-input");
    return (
      this.db
        .prepare(
          "UPDATE jobs SET lease_expires_at = ? WHERE id = ? AND submission_id = ? AND state = 'leased' AND lease_token = ? AND lease_expires_at > ?",
        )
        .run(
          now + leaseMs,
          claim.jobId,
          claim.submissionId,
          claim.leaseToken,
          now,
        ).changes === 1
    );
  }

  private active(claim: Claim, now: number): JobRow {
    const job = this.one<JobRow>(
      "SELECT * FROM jobs WHERE id = ? AND submission_id = ?",
      claim.jobId,
      claim.submissionId,
    );
    if (
      job?.state !== "leased" ||
      job.lease_token !== claim.leaseToken ||
      job.lease_expires_at === null ||
      job.lease_expires_at <= now
    )
      throw new WorkflowError("lease-lost");
    return job;
  }

  private submission(id: string): SubmissionRow {
    const submission = this.one<SubmissionRow>(
      "SELECT * FROM submissions WHERE id = ?",
      id,
    );
    if (!submission) throw new Problem("not-found");
    return submission;
  }

  private constraints(labId: number): Constraint[] {
    return this.all(
      "SELECT constraint_id AS id, text, deduction_tenths AS deductionTenths FROM lab_constraints WHERE lab_id = ? ORDER BY position",
      labId,
    );
  }

  private current(submission: SubmissionRow): boolean {
    return !!this.one(
      "SELECT 1 FROM counted_heads WHERE counted_id = ? AND submission_id = ?",
      submission.counted_id,
      submission.id,
    );
  }

  retryJob(claim: Claim, code: string, now: number, delayMs = 1000): void {
    if (
      !/^[a-z0-9_]{1,80}$/.test(code) ||
      !Number.isSafeInteger(delayMs) ||
      delayMs < 0 ||
      delayMs > 3_600_000
    )
      throw new WorkflowError("invalid-input");
    this.write(() => {
      const job = this.active(claim, now);
      this.db
        .prepare(
          "UPDATE attempts SET outcome = 'infrastructure_error', finished_at = ?, error_code = ? WHERE lease_token = ?",
        )
        .run(now, code, claim.leaseToken);
      this.db
        .prepare(
          "UPDATE jobs SET state = ?, available_at = ?, lease_token = NULL, lease_owner = NULL, lease_expires_at = NULL, last_error_code = ? WHERE id = ?",
        )
        .run(
          job.attempt_count >= job.max_attempts ? "failed" : "retry_wait",
          now + delayMs,
          code,
          claim.jobId,
        );
    });
  }

  /** Queue a judged submission again without consuming an infrastructure attempt. */
  deferModelReview(
    claim: Claim,
    now: number,
    wakeAt: number,
    groqAccount?: string,
  ): boolean {
    if (!Number.isSafeInteger(wakeAt) || wakeAt <= now)
      throw new WorkflowError("invalid-input");
    return this.write(() => {
      this.active(claim, now);
      const submission = this.submission(claim.submissionId);
      const prior = this.one<{ n: number }>(
        "SELECT COUNT(*) AS n FROM attempts WHERE job_id=? AND error_code='model_quota_wait'",
        claim.jobId,
      )!.n;
      if (
        submission.judge_status !== "AC" ||
        prior >= maxModelDeferrals ||
        wakeAt >= submission.received_at + maxModelWaitMs
      )
        return false;
      this.db
        .prepare(
          "UPDATE attempts SET outcome='infrastructure_error',finished_at=?,error_code='model_quota_wait' WHERE lease_token=?",
        )
        .run(now, claim.leaseToken);
      this.db
        .prepare(
          `UPDATE jobs SET state='retry_wait',attempt_count=attempt_count-1,available_at=?,
          lease_token=NULL,lease_owner=NULL,lease_expires_at=NULL,last_error_code='model_quota_wait',deferred_groq_account=? WHERE id=?`,
        )
        .run(wakeAt, groqAccount ?? null, claim.jobId);
      return true;
    });
  }

  private finish(claim: Claim, now: number): void {
    this.db
      .prepare(
        "UPDATE attempts SET outcome = 'completed', finished_at = ? WHERE lease_token = ?",
      )
      .run(now, claim.leaseToken);
    this.db
      .prepare(
        "UPDATE jobs SET state = 'completed', lease_token = NULL, lease_owner = NULL, lease_expires_at = NULL, last_error_code = NULL WHERE id = ?",
      )
      .run(claim.jobId);
  }

  recordJudgeResult(claim: Claim, result: JudgeResult, now: number): void {
    if (
      !judgeVerdicts.has(result.judgeStatus) ||
      !Array.isArray(result.tests) ||
      result.tests.some((v) => !judgeVerdicts.has(v))
    )
      throw new WorkflowError("invalid-input");
    this.write(() => {
      this.active(claim, now);
      const submission = this.submission(claim.submissionId);
      if (submission.judge_status !== null)
        throw new WorkflowError("invalid-input");
      const accepted = result.judgeStatus === "AC";
      if (
        accepted &&
        (result.tests.length !==
          this.one<{ n: number }>(
            "SELECT COUNT(*) AS n FROM lab_tests WHERE lab_id = ?",
            submission.lab_id,
          )!.n ||
          result.tests.some((verdict) => verdict !== "AC"))
      )
        throw new WorkflowError("invalid-input");
      this.db
        .prepare(
          "UPDATE submissions SET judge_status = ?, test_results = ?, checker_status = ?, review_initialized = ? WHERE id = ?",
        )
        .run(
          result.judgeStatus,
          JSON.stringify(result.tests),
          accepted ? "running" : "not_required",
          accepted ? 0 : 1,
          submission.id,
        );
      if (this.current(submission))
        this.db
          .prepare(
            "UPDATE counted_submissions SET judge_status = ?, score_tenths = 0 WHERE id = ?",
          )
          .run(result.judgeStatus, submission.counted_id);
      if (!accepted) this.finish(claim, now);
    });
  }

  private evidenceValid(evidence: EvidenceLine[], source: string): boolean {
    if (!Array.isArray(evidence) || evidence.length > 1000) return false;
    const lines = source.split(/\r?\n/);
    return evidence.every(
      (e) =>
        e &&
        Number.isInteger(e.line) &&
        e.line >= 1 &&
        typeof e.text === "string" &&
        lines[e.line - 1] === e.text,
    );
  }

  completeChecking(
    claim: Claim,
    evaluations: ConstraintEvaluation[],
    now: number,
  ): boolean {
    return this.write(() => {
      const existing = this.one<JobRow>(
        "SELECT * FROM jobs WHERE id = ? AND submission_id = ?",
        claim.jobId,
        claim.submissionId,
      );
      if (existing?.state === "completed") return false;
      this.active(claim, now);
      const submission = this.submission(claim.submissionId);
      const constraints = this.snapshot(submission.id).constraints;
      if (
        submission.judge_status !== "AC" ||
        !Array.isArray(evaluations) ||
        evaluations.length !== constraints.length ||
        evaluations.some(
          (evaluation) => evaluation === null || typeof evaluation !== "object",
        ) ||
        new Set(evaluations.map((e) => e.constraintId)).size !==
          constraints.length ||
        evaluations.some(
          (e) =>
            !constraints.some((c) => c.id === e.constraintId) ||
            !["pass", "violation", "unsure"].includes(e.verdict) ||
            !["hard-rule", "model", "guardrail"].includes(e.source) ||
            !this.evidenceValid(e.evidence, submission.source) ||
            (e.verdict === "violation" && !e.evidence.length) ||
            (e.reason !== undefined &&
              (typeof e.reason !== "string" || e.reason.length > 2000)),
        )
      )
        throw new WorkflowError("invalid-checker-result");
      this.db
        .prepare("INSERT INTO verdict_sets VALUES (?, ?, ?)")
        .run(submission.id, claim.attemptId, now);
      for (const evaluation of evaluations) {
        this.db
          .prepare("INSERT INTO verdicts VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(
            submission.id,
            submission.lab_id,
            evaluation.constraintId,
            evaluation.verdict,
            evaluation.source,
            JSON.stringify(evaluation.evidence),
            evaluation.reason ?? null,
          );
        const reviewId = randomUUID();
        this.db
          .prepare(
            "INSERT INTO reviews (id, submission_id, constraint_id) VALUES (?, ?, ?)",
          )
          .run(reviewId, submission.id, evaluation.constraintId);
        this.db
          .prepare(
            "INSERT INTO review_obligations(review_id, submission_id, counted_id, constraint_id, classification) VALUES (?, ?, ?, ?, ?)",
          )
          .run(
            reviewId,
            submission.id,
            submission.counted_id,
            evaluation.constraintId,
            evaluation.verdict === "violation"
              ? "mandatory_violation"
              : evaluation.verdict === "unsure"
                ? "mandatory_unsure"
                : "legacy_all",
          );
        if (this.current(submission))
          this.db
            .prepare(
              "INSERT INTO review_items (submission_id, constraint_id, decision) VALUES (?, ?, NULL)",
            )
            .run(submission.counted_id, evaluation.constraintId);
      }
      this.db
        .prepare(
          "UPDATE submissions SET checker_status = 'complete', review_initialized = 1 WHERE id = ?",
        )
        .run(submission.id);
      this.finish(claim, now);
      return true;
    });
  }

  getSubmissionForStudent(
    actor: Principal,
    submissionId: string,
  ): StudentStatus {
    this.role(actor, "student");
    const row = this.one<SubmissionRow & { state: string }>(
      "SELECT s.*, j.state FROM submissions s JOIN jobs j ON j.submission_id = s.id JOIN labs l ON l.id = s.lab_id JOIN enrollments e ON e.class_id = l.class_id AND e.student_id = s.student_id WHERE s.id = ? AND s.student_id = ?",
      submissionId,
      actor.id,
    );
    if (!row) throw new Problem("not-found");
    const statuses: Record<string, StudentStatus["status"]> = {
      queued: "queued",
      leased: "running",
      retry_wait: "retrying",
      completed: "completed",
      failed: "failed",
    };
    return {
      submissionId,
      status: statuses[row.state]!,
      judgeVerdict: row.judge_status,
      testVerdicts: JSON.parse(row.test_results) as JudgeVerdict[],
      createdAt: new Date(row.received_at).toISOString(),
    };
  }

  getPublishedResultForStudent(
    actor: Principal,
    submissionId: string,
  ): {
    labId: number;
    submissionId: string;
    judgeVerdict: JudgeVerdict;
    markTenths: number;
    deductions: { constraintId: string; deductionTenths: number }[];
    publishedAt: string;
  } {
    this.role(actor, "student");
    const row = this.one<{
      lab_id: number;
      submission_id: string;
      judge_status: JudgeVerdict;
      score_tenths: number;
      deductions: string;
      published_at: string;
    }>(
      `SELECT result.lab_id, result.submission_id, result.judge_status,
              result.score_tenths, result.deductions, result.published_at
       FROM published_results result
       JOIN labs lab ON lab.id = result.lab_id
       JOIN enrollments enrollment
         ON enrollment.class_id = lab.class_id AND enrollment.student_id = result.student_id
       WHERE result.submission_id = ? AND result.student_id = ?`,
      submissionId,
      actor.id,
    );
    if (!row) throw new Problem("not-found");
    return {
      labId: row.lab_id,
      submissionId: row.submission_id,
      judgeVerdict: row.judge_status,
      markTenths: row.score_tenths,
      deductions: JSON.parse(row.deductions) as {
        constraintId: string;
        deductionTenths: number;
      }[],
      publishedAt: row.published_at,
    };
  }

  getReviewQueue(actor: Principal, labId: number): { items: ReviewItem[] } {
    this.requireOwnedLab(actor, labId);
    const rows = this.all<Omit<ReviewItem, "evidence"> & { evidence: string }>(
      `SELECT r.id AS reviewId, r.submission_id AS submissionId, r.constraint_id AS constraintId, json_extract(c.value,'$.text') AS constraintText, json_extract(c.value,'$.deductionTenths') AS deductionTenths, v.verdict, v.evidence, v.reason, r.decision, r.version AS reviewVersion
      FROM reviews r JOIN submissions s ON s.id = r.submission_id
      JOIN counted_heads h ON h.submission_id = s.id
      JOIN verdicts v ON v.submission_id = s.id AND v.constraint_id = r.constraint_id
      JOIN review_obligations o ON o.review_id = r.id AND o.state = 'active'
      JOIN submission_snapshots snap ON snap.submission_id=s.id JOIN json_each(snap.payload,'$.constraints') c ON json_extract(c.value,'$.id')=r.constraint_id
      WHERE s.lab_id = ? AND EXISTS (
        SELECT 1 FROM labs l JOIN ta_classes membership ON membership.class_id = l.class_id
        WHERE l.id = s.lab_id AND membership.ta_id = ?
      ) ORDER BY s.received_at, s.id, c.key`,
      labId,
      actor.id,
    );
    return {
      items: rows.map((row) => ({
        ...row,
        evidence: JSON.parse(row.evidence) as EvidenceLine[],
      })),
    };
  }

  reviewConstraint(
    actor: Principal,
    reviewId: string,
    input: ReviewDecision,
    now: number,
  ): void {
    this.write(() => {
      this.role(actor, "ta");
      const review = this.one<{
        submission_id: string;
        constraint_id: string;
        version: number;
        decision: string | null;
      }>(
        "SELECT r.* FROM reviews r JOIN review_obligations o ON o.review_id=r.id AND o.state='active' WHERE r.id=?",
        reviewId,
      );
      if (!review) throw new Problem("not-found");
      const submission = this.submission(review.submission_id);
      this.requireOwnedLab(actor, submission.lab_id);
      if (
        this.one(
          "SELECT 1 FROM publications WHERE lab_id = ?",
          submission.lab_id,
        )
      )
        throw new WorkflowError("already-published");
      if (!this.current(submission))
        throw new WorkflowError("stale-submission");
      if (review.version !== input.expectedVersion)
        throw new WorkflowError("review-conflict");
      if (
        !["pass", "violation"].includes(input.decision) ||
        !this.evidenceValid(input.evidence, submission.source) ||
        (input.decision === "violation" && !input.evidence.length) ||
        !input.reason.trim() ||
        input.reason.length > 2000 ||
        !Number.isSafeInteger(now)
      )
        throw new WorkflowError("invalid-input");
      const evidence = JSON.stringify(input.evidence);
      this.db
        .prepare(
          "UPDATE reviews SET decision = ?, evidence = ?, reason = ?, reviewer_id = ?, reviewed_at = ?, version = version + 1 WHERE id = ?",
        )
        .run(input.decision, evidence, input.reason, actor.id, now, reviewId);
      this.db
        .prepare("INSERT INTO review_audit VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(
          randomUUID(),
          reviewId,
          actor.id,
          review.decision,
          input.decision,
          evidence,
          input.reason,
          now,
          review.version + 1,
        );
      this.db
        .prepare(
          "UPDATE review_items SET decision = ? WHERE submission_id = ? AND constraint_id = ?",
        )
        .run(input.decision, submission.counted_id, review.constraint_id);
      if (
        !this.one(
          "SELECT 1 FROM reviews r JOIN review_obligations o ON o.review_id = r.id AND o.state = 'active' WHERE r.submission_id = ? AND r.decision IS NULL",
          submission.id,
        )
      ) {
        const deductions = this.one<{ total: number }>(
          "SELECT COALESCE(SUM(json_extract(c.value,'$.deductionTenths')),0) AS total FROM reviews r JOIN submissions sub ON sub.id=r.submission_id JOIN submission_snapshots snap ON snap.submission_id=r.submission_id JOIN json_each(snap.payload,'$.constraints') c ON json_extract(c.value,'$.id')=r.constraint_id WHERE sub.lab_id = ? AND r.submission_id = ? AND r.decision='violation'",
          submission.lab_id,
          submission.id,
        )!.total;
        this.db
          .prepare(
            "UPDATE counted_submissions SET score_tenths = ? WHERE id = ?",
          )
          .run(Math.max(0, 100 - deductions), submission.counted_id);
      }
    });
  }
}

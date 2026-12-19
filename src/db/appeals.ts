import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { Problem } from "../problem.ts";
import type { Principal } from "../repository.ts";

const appealWindowMs = 7 * 24 * 60 * 60 * 1_000;
const appealProjection = `SELECT a.id, a.submission_id AS submissionId,
  a.constraint_id AS constraintId, a.reason, a.created_at AS createdAt,
  d.decision AS outcome, d.actor_id AS decidedBy, d.reason AS decisionReason,
  d.decided_at AS decidedAt FROM appeals a
  LEFT JOIN appeal_decisions d ON d.appeal_id = a.id`;

type Outcome = "accepted" | "rejected";
type AppealRow = {
  id: string;
  submissionId: string;
  constraintId: string;
  reason: string;
  createdAt: number;
  outcome: Outcome | null;
  decidedBy: string | null;
  decisionReason: string | null;
  decidedAt: number | null;
};
type PublishedRow = {
  lab_id: number;
  score_tenths: number;
  judge_status: string;
  published_at: string;
  deductions: string;
};
type Deduction = { constraintId: string; deductionTenths: number };

function appealView(row: AppealRow) {
  return {
    id: row.id,
    submissionId: row.submissionId,
    constraintId: row.constraintId,
    reason: row.reason,
    createdAt: new Date(row.createdAt).toISOString(),
    status: row.outcome ?? "pending",
    decision:
      row.outcome === null
        ? null
        : {
            outcome: row.outcome,
            actorId: row.decidedBy,
            reason: row.decisionReason,
            at: new Date(row.decidedAt!).toISOString(),
          },
  };
}

function reasonInput(input: unknown) {
  if (typeof input !== "string" || !input.trim() || input.length > 2000)
    throw new Problem("validation", [
      { pointer: "/reason", detail: "provide 1–2000 characters" },
    ]);
  return input.trim();
}

export class AppealsRepository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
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

  private studentResult(actor: Principal, id: string): PublishedRow {
    if (actor.role !== "student") throw new Problem("forbidden");
    const row = this.db
      .prepare(
        `SELECT result.* FROM published_results result
      JOIN labs lab ON lab.id = result.lab_id
      JOIN enrollments member ON member.class_id = lab.class_id AND member.student_id = result.student_id
      WHERE result.submission_id = ? AND result.student_id = ?`,
      )
      .get(id, actor.id) as PublishedRow | undefined;
    if (!row) throw new Problem("not-found");
    return row;
  }

  private assertTa(actor: Principal, labId: number) {
    if (actor.role !== "ta") throw new Problem("forbidden");
    if (
      !this.db
        .prepare(
          `SELECT 1 FROM labs lab JOIN ta_classes member
      ON member.class_id = lab.class_id WHERE lab.id = ? AND member.ta_id = ?`,
        )
        .get(labId, actor.id)
    )
      throw new Problem("not-found");
  }

  private getAppeal(id: string): AppealRow {
    const row = this.db
      .prepare(`${appealProjection} WHERE a.id = ?`)
      .get(id) as AppealRow | undefined;
    if (!row) throw new Problem("not-found");
    return row;
  }

  grade(actor: Principal, id: string) {
    const row = this.studentResult(actor, id);
    const details = this.db
      .prepare(
        `SELECT constraint_id, constraint_text, evidence, reason
      FROM published_deduction_details WHERE lab_id = ? AND submission_id = ?`,
      )
      .all(row.lab_id, id);
    const appeals = this.db
      .prepare(`${appealProjection} WHERE a.lab_id = ? AND a.submission_id = ?`)
      .all(row.lab_id, id) as AppealRow[];
    const deductions = (JSON.parse(row.deductions) as Deduction[]).map(
      (deduction) => {
        const detail = details.find(
          (entry) => entry.constraint_id === deduction.constraintId,
        );
        const appeal = appeals.find(
          (entry) => entry.constraintId === deduction.constraintId,
        );
        return {
          ...deduction,
          constraintText: detail?.constraint_text ?? null,
          evidence: detail
            ? (JSON.parse(String(detail.evidence)) as unknown)
            : null,
          reason: detail?.reason ?? null,
          appeal: appeal ? appealView(appeal) : null,
        };
      },
    );
    const hasAccepted = appeals.some((appeal) => appeal.outcome === "accepted");
    return {
      labId: row.lab_id,
      submissionId: id,
      publishedAt: row.published_at,
      appealDeadline: new Date(
        Date.parse(row.published_at) + appealWindowMs,
      ).toISOString(),
      originalMarkTenths: row.score_tenths,
      effectiveMarkTenths:
        row.judge_status === "AC" && hasAccepted
          ? Math.max(
              0,
              100 -
                deductions.reduce(
                  (sum, item) =>
                    sum +
                    (item.appeal?.status === "accepted"
                      ? 0
                      : item.deductionTenths),
                  0,
                ),
            )
          : row.score_tenths,
      deductions,
    };
  }

  publishedSource(actor: Principal, id: string) {
    const result = this.studentResult(actor, id);
    const row = this.db
      .prepare(
        "SELECT source FROM submissions WHERE id=? AND lab_id=? AND student_id=?",
      )
      .get(id, result.lab_id, actor.id);
    if (typeof row?.source !== "string") throw new Problem("not-found");
    return { source: row.source };
  }

  open(
    actor: Principal,
    id: string,
    body: Record<string, unknown>,
    now: number,
  ) {
    return this.write(() => {
      const result = this.studentResult(actor, id);
      const constraint = (JSON.parse(result.deductions) as Deduction[]).find(
        (item) => item.constraintId === body.constraintId,
      );
      if (!constraint) throw new Problem("not-found");
      const reason = reasonInput(body.reason);
      const existing = this.db
        .prepare(
          `${appealProjection} WHERE a.lab_id = ? AND a.submission_id = ? AND a.constraint_id = ?`,
        )
        .get(result.lab_id, id, constraint.constraintId) as
        AppealRow | undefined;
      if (existing) {
        if (existing.reason !== reason) throw new Problem("workflow-conflict");
        return { created: false, appeal: appealView(existing) };
      }
      if (now >= Date.parse(result.published_at) + appealWindowMs)
        throw new Problem(
          "workflow-conflict",
          undefined,
          "The seven-day appeal window has closed.",
        );
      const appealId = randomUUID();
      this.db
        .prepare(
          `INSERT INTO appeals (id, lab_id, submission_id, constraint_id, student_id, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          appealId,
          result.lab_id,
          id,
          constraint.constraintId,
          actor.id,
          reason,
          now,
        );
      return { created: true, appeal: appealView(this.getAppeal(appealId)) };
    });
  }

  list(actor: Principal, labId: number) {
    this.assertTa(actor, labId);
    const rows = this.db
      .prepare(
        `${appealProjection} WHERE a.lab_id = ? ORDER BY a.created_at, a.id`,
      )
      .all(labId) as AppealRow[];
    const detailQuery = this.db
      .prepare(`SELECT constraint_text, evidence, reason
      FROM published_deduction_details WHERE lab_id=? AND submission_id=? AND constraint_id=?`);
    return {
      items: rows.map((row) => {
        const detail = detailQuery.get(
          labId,
          row.submissionId,
          row.constraintId,
        );
        return {
          ...appealView(row),
          deduction: detail
            ? {
                text: detail.constraint_text,
                evidence: JSON.parse(String(detail.evidence)) as unknown,
                reason: detail.reason,
              }
            : null,
        };
      }),
    };
  }

  decide(
    actor: Principal,
    id: string,
    body: Record<string, unknown>,
    now: number,
  ) {
    if (actor.role !== "ta") throw new Problem("forbidden");
    return this.write(() => {
      const resource = this.db
        .prepare("SELECT lab_id FROM appeals WHERE id = ?")
        .get(id);
      if (!resource) throw new Problem("not-found");
      this.assertTa(actor, Number(resource.lab_id));
      if (body.decision !== "accepted" && body.decision !== "rejected")
        throw new Problem("validation");
      const reason = reasonInput(body.reason);
      const existing = this.getAppeal(id);
      if (existing.outcome !== null) {
        if (
          existing.outcome !== body.decision ||
          existing.decisionReason !== reason
        )
          throw new Problem("workflow-conflict");
        return appealView(existing);
      }
      this.db
        .prepare(
          `INSERT INTO appeal_decisions (appeal_id, decision, actor_id, reason, decided_at)
        VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, body.decision, actor.id, reason, now);
      return appealView(this.getAppeal(id));
    });
  }
}

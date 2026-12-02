import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { Problem } from "../problem.ts";

export function assertWorkflowReady(db: DatabaseSync, labId: number): void {
  const policy = db
    .prepare("SELECT publication_policy FROM labs WHERE id=?")
    .get(labId) as { publication_policy: string } | undefined;
  if (
    !policy ||
    !["legacy_all_review", "human_gate_v1"].includes(policy.publication_policy)
  )
    throw new Problem("reviews-pending");
  const gate = db
    .prepare(
      "SELECT state, eligible_pass_count, required_sample_count, verdict_set_fingerprint FROM human_gate_labs WHERE lab_id=?",
    )
    .get(labId) as
    | {
        state: string;
        eligible_pass_count: number;
        required_sample_count: number;
        verdict_set_fingerprint: string;
      }
    | undefined;
  if (policy.publication_policy === "human_gate_v1") {
    if (!gate) throw new Problem("reviews-pending");
    if (gate.state !== "frozen" && gate.state !== "published")
      throw new Problem("reviews-pending");
    const candidates = db
      .prepare(
        `SELECT v.submission_id, v.constraint_id FROM counted_heads h
         JOIN submissions s ON s.id=h.submission_id
         JOIN verdicts v ON v.submission_id=s.id
         WHERE s.lab_id=? AND s.judge_status='AC' AND s.checker_status='complete'
           AND s.review_initialized=1 AND v.verdict='pass'
         ORDER BY v.submission_id, v.constraint_id`,
      )
      .all(labId) as Array<{ submission_id: string; constraint_id: string }>;
    const fingerprint = createHash("sha256")
      .update(
        candidates
          .map((row) => `${row.submission_id}:${row.constraint_id}`)
          .join("\n"),
      )
      .digest("hex");
    const samples = db
      .prepare("SELECT COUNT(*) AS n FROM human_gate_samples WHERE lab_id=?")
      .get(labId) as { n: number };
    const invalidSample = db
      .prepare(
        `SELECT 1 FROM human_gate_samples sample
         LEFT JOIN counted_heads h ON h.counted_id=sample.counted_id AND h.submission_id=sample.submission_id
         WHERE sample.lab_id=? AND h.counted_id IS NULL LIMIT 1`,
      )
      .get(labId);
    const pendingRequiredReview = db
      .prepare(
        `SELECT 1 FROM review_obligations o JOIN submissions s ON s.id=o.submission_id
         JOIN reviews r ON r.id=o.review_id
         JOIN counted_heads h ON h.submission_id=s.id
         WHERE s.lab_id=? AND o.state='active' AND r.decision IS NULL LIMIT 1`,
      )
      .get(labId);
    if (
      gate.eligible_pass_count !== candidates.length ||
      gate.required_sample_count !== Math.ceil(candidates.length / 10) ||
      samples.n !== gate.required_sample_count ||
      fingerprint !== gate.verdict_set_fingerprint ||
      invalidSample ||
      pendingRequiredReview
    )
      throw new Problem("reviews-pending");
    return;
  }
  const incomplete = db
    .prepare(
      `
    SELECT 1 FROM counted_heads h JOIN submissions s ON s.id = h.submission_id
    LEFT JOIN jobs j ON j.submission_id = s.id
    WHERE s.lab_id = ? AND (
      j.id IS NULL OR j.state <> 'completed' OR s.review_initialized <> 1
      OR s.checker_status NOT IN ('complete','not_required')
      OR (s.judge_status = 'AC' AND (
        NOT EXISTS (SELECT 1 FROM verdict_sets v WHERE v.submission_id = s.id)
        OR (SELECT COUNT(*) FROM verdicts v WHERE v.submission_id = s.id)
          <> (SELECT json_array_length(payload,'$.constraints') FROM submission_snapshots WHERE submission_id=s.id)
        OR (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = s.id)
          <> (SELECT json_array_length(payload,'$.constraints') FROM submission_snapshots WHERE submission_id=s.id)
        OR (SELECT COUNT(*) FROM review_items r WHERE r.submission_id = s.counted_id)
          <> (SELECT json_array_length(payload,'$.constraints') FROM submission_snapshots WHERE submission_id=s.id)
        OR EXISTS (SELECT 1 FROM reviews r WHERE r.submission_id = s.id AND r.decision IS NULL)
      ))
    ) LIMIT 1
  `,
    )
    .get(labId);
  if (incomplete) throw new Problem("reviews-pending");
}

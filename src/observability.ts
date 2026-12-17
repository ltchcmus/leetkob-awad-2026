import { AsyncLocalStorage } from "node:async_hooks";
import { timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

type WorkerStage =
  | "queue.claim"
  | "sandbox"
  | "sandbox.compile"
  | "sandbox.storage.recovered"
  | "sandbox.storage.exhausted"
  | "sandbox.run"
  | "judge.stored"
  | "hard-rules"
  | "model.storage.recovered"
  | "model.storage.exhausted"
  | "model.quota.wait"
  | "model.quota.resume"
  | "verdict.stored"
  | "job.retry"
  | "job.quarantined"
  | "job.completed";
type Event = {
  stage: "http.response" | WorkerStage;
  service: "api" | "worker";
  at: number;
  submissionId?: string | undefined;
  attemptId?: string | undefined;
  durationMs: number;
  httpStatus?: number | undefined;
};
type TraceContext = {
  record: (event: Event) => void;
  submissionId: string;
  attemptId: string;
};
export const workerTrace = new AsyncLocalStorage<TraceContext>();

export function observeWorker(stage: WorkerStage, durationMs: number) {
  const context = workerTrace.getStore();
  if (context)
    context.record({
      service: "worker",
      stage,
      durationMs,
      at: Date.now(),
      submissionId: context.submissionId,
      attemptId: context.attemptId,
    });
}

const minute = 60_000;
const windowMs = 15 * minute;
const retention = 7 * 24 * 60 * minute;

export class Operations {
  private readonly db: DatabaseSync;
  private nextPrune = 0;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  record(event: Event) {
    try {
      const duration = Math.max(0, Math.round(event.durationMs));
      this.db
        .prepare(
          `INSERT INTO operational_events (at, service, stage, submission_id, attempt_id, duration_ms, http_status)
        VALUES (?,?,?,?,?,?,?)`,
        )
        .run(
          event.at,
          event.service,
          event.stage,
          event.submissionId ?? null,
          event.attemptId ?? null,
          duration,
          event.httpStatus ?? null,
        );
      if (event.at >= this.nextPrune) {
        this.db
          .prepare("DELETE FROM operational_events WHERE at < ?")
          .run(event.at - retention);
        this.db
          .prepare("DELETE FROM judge_slo_transitions WHERE at < ?")
          .run(event.at - retention);
        this.nextPrune = event.at + minute;
      }
      console.info(
        JSON.stringify({
          level:
            event.httpStatus !== undefined && event.httpStatus >= 500
              ? "error"
              : "info",
          time: new Date(event.at).toISOString(),
          service: event.service,
          stage: event.stage,
          submissionId: event.submissionId,
          traceId: event.submissionId,
          attemptId: event.attemptId,
          durationMs: duration,
          status: event.httpStatus,
        }),
      );
    } catch {
      console.warn(
        JSON.stringify({
          level: "warn",
          service: event.service,
          stage: "telemetry.write-failed",
        }),
      );
    }
  }

  updateSlo(now = Date.now()) {
    try {
      this.db
        .prepare(
          `INSERT INTO judge_slo_transitions (at,state,eligible,within_target)
        SELECT ?, CASE WHEN within_target * 20 < eligible * 19 THEN 'firing' ELSE 'recovered' END,
          eligible, within_target FROM (
            SELECT COUNT(*) AS eligible, COALESCE(SUM(CASE WHEN EXISTS(
              SELECT 1 FROM operational_events e WHERE e.submission_id=s.id AND e.stage='judge.stored' AND e.at <= s.received_at + 60000
            ) THEN 1 ELSE 0 END),0) AS within_target
            FROM submissions s WHERE s.received_at BETWEEN ? AND ?
          ) WHERE eligible > 0 AND (within_target * 20 < eligible * 19) <>
            COALESCE((SELECT state='firing' FROM judge_slo_transitions ORDER BY id DESC LIMIT 1),0)`,
        )
        .run(now, now - windowMs, now - minute);
    } catch {
      console.warn(
        JSON.stringify({
          level: "warn",
          service: "api",
          stage: "slo.write-failed",
        }),
      );
    }
  }

  snapshot(now = Date.now(), labId?: number) {
    const since = now - windowMs;
    return {
      at: new Date(now).toISOString(),
      windowSeconds: windowMs / 1_000,
      requests: this.db
        .prepare(
          `SELECT COUNT(*) AS count, COUNT(CASE WHEN http_status>=400 THEN 1 END) AS errors,
        ROUND(COUNT(*)/900.0,4) AS perSecond FROM operational_events WHERE stage='http.response' AND at>=?`,
        )
        .get(since),
      queue: this.db
        .prepare(
          `SELECT COUNT(*) AS depth, MAX(? - s.received_at) AS oldestAgeMs FROM jobs j
        JOIN submissions s ON s.id=j.submission_id WHERE j.state IN ('queued','retry_wait','leased') AND (? IS NULL OR s.lab_id=?)`,
        )
        .get(now, labId ?? null, labId ?? null),
      judge: this.db
        .prepare(
          `SELECT COUNT(*) AS count, AVG(e.at-s.received_at) AS meanReceiptToResultMs FROM operational_events e
        JOIN submissions s ON s.id=e.submission_id WHERE e.stage='judge.stored' AND e.at>=? AND (? IS NULL OR s.lab_id=?)`,
        )
        .get(since, labId ?? null, labId ?? null),
      model: this.db
        .prepare(
          `SELECT COUNT(*) AS calls, COUNT(DISTINCT j.submission_id) AS submissions,
        AVG(json_extract(d.final_log,'$.latencyMs')) AS meanLatencyMs,
        COUNT(CASE WHEN json_extract(d.final_log,'$.outcome')='timeout' THEN 1 END) AS timeouts,
        COUNT(CASE WHEN json_extract(d.final_log,'$.outcome')<>'success' THEN 1 END) AS errors,
        COUNT(CASE WHEN json_extract(d.final_log,'$.outcome') IS NULL THEN 1 END) AS outcomesUnavailable
        FROM model_dispatches d JOIN attempts a ON a.id=d.attempt_id JOIN jobs j ON j.id=a.job_id
        JOIN submissions s ON s.id=j.submission_id WHERE d.reservation_id IS NOT NULL
        AND COALESCE(d.transport_outcome,'')<>'cancelled_before_post' AND d.started_at>=? AND (? IS NULL OR s.lab_id=?)`,
        )
        .get(labId === undefined ? since : 0, labId ?? null, labId ?? null),
      verdicts: this.db
        .prepare(
          `SELECT COUNT(*) AS total, COUNT(CASE WHEN v.verdict='unsure' THEN 1 END) AS unsure,
        AVG(v.verdict='unsure') AS unsureShare FROM verdicts v JOIN verdict_sets vs ON vs.submission_id=v.submission_id
        WHERE vs.completed_at>=? AND (? IS NULL OR v.lab_id=?)`,
        )
        .get(since, labId ?? null, labId ?? null),
      spend: this.db
        .prepare(
          `SELECT p.lab_id AS labId,p.provider,p.max_cost AS capMicrousd,
        (SELECT SUM(q.usage_cost) FROM quota_reservations q WHERE q.lab_id=p.lab_id AND q.provider=p.provider AND q.state='settled') AS settledMicrousd,
        (SELECT COUNT(*) FROM quota_reservations q WHERE q.lab_id=p.lab_id AND q.provider=p.provider AND (q.state<>'settled' OR q.usage_cost IS NULL)) AS unsettledOrUnknown
        FROM quota_policies p WHERE (? IS NULL OR p.lab_id=?) ORDER BY p.lab_id DESC,p.provider LIMIT 200`,
        )
        .all(labId ?? null, labId ?? null),
      slo: {
        minimumShare: 0.95,
        targetMs: minute,
        transitions: this.db
          .prepare(
            "SELECT at,state,eligible,within_target AS withinTarget FROM judge_slo_transitions ORDER BY id DESC LIMIT 50",
          )
          .all(),
      },
    };
  }

  trace(submissionId: string) {
    const attempts = this.db
      .prepare(
        `SELECT a.id AS attemptId, a.started_at AS at, a.started_at-s.received_at AS receiptToClaimMs, a.outcome
      FROM attempts a JOIN jobs j ON j.id=a.job_id JOIN submissions s ON s.id=j.submission_id
      WHERE s.id=? ORDER BY a.number`,
      )
      .all(submissionId);
    const events = this.db
      .prepare(
        `SELECT at,service,stage,attempt_id AS attemptId,duration_ms AS durationMs,http_status AS status
      FROM operational_events WHERE submission_id=? ORDER BY at,id LIMIT 1000`,
      )
      .all(submissionId);
    const model = this.db
      .prepare(
        `SELECT d.started_at AS at,d.attempt_id AS attemptId,d.provider,d.requested_model AS model,
      json_extract(d.final_log,'$.modelActual') AS actualModel,
      json_extract(d.final_log,'$.usage.inputTokens') AS inputTokens,json_extract(d.final_log,'$.usage.outputTokens') AS outputTokens,
      json_extract(d.final_log,'$.usage.reasoningTokens') AS reasoningTokens,
      json_extract(d.final_log,'$.latencyMs') AS durationMs,json_extract(d.final_log,'$.outcome') AS outcome
      FROM model_dispatches d JOIN attempts a ON a.id=d.attempt_id JOIN jobs j ON j.id=a.job_id
      WHERE j.submission_id=? AND d.reservation_id IS NOT NULL
        AND COALESCE(d.transport_outcome,'')<>'cancelled_before_post' ORDER BY d.started_at LIMIT 1000`,
      )
      .all(submissionId);
    return { traceId: submissionId, submissionId, attempts, events, model };
  }
}

export function observerAuthorized(
  header: string | undefined,
  token: string | undefined,
) {
  if (!token || token.length < 32 || !header) return false;
  const expected = Buffer.from(`Bearer ${token}`);
  const received = Buffer.from(header);
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}

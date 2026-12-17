import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type QuotaPolicy = {
  labId: number;
  provider: string;
  maxCalls: number;
  maxTokens: number;
  maxCostMicrousd: number;
  requestsPerMinute: number;
  requestsPerDay?: number;
  tokensPerMinute: number;
  tokensPerDay?: number;
  concurrency: number;
  verifiedFree: boolean;
};
type Reservation =
  | { allowed: false; reason: string }
  | { allowed: true; reservationId: string; dispatchAllowed: boolean };

export class DurableLedger {
  constructor(db: DatabaseSync) {
    this.db = db;
  }
  private readonly db: DatabaseSync;
  private transaction<T>(action: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = action();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }
  configure(policy: QuotaPolicy): void {
    const numbers = [
      policy.labId,
      policy.maxCalls,
      policy.maxTokens,
      policy.maxCostMicrousd,
      policy.requestsPerMinute,
      policy.requestsPerDay ?? policy.maxCalls,
      policy.tokensPerMinute,
      policy.tokensPerDay ?? 0,
      policy.concurrency,
    ];
    if (
      numbers.some((n) => !Number.isSafeInteger(n) || n < 0) ||
      !policy.provider ||
      policy.concurrency < 1
    )
      throw new Error("invalid_quota_policy");
    this.db
      .prepare(
        `INSERT INTO quota_policies (lab_id,provider,max_calls,max_tokens,max_cost,rpd,rpm,tpm,concurrency,verified_free,tpd) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(lab_id,provider) DO UPDATE SET max_calls=excluded.max_calls,max_tokens=excluded.max_tokens,max_cost=excluded.max_cost,rpd=excluded.rpd,rpm=excluded.rpm,tpm=excluded.tpm,concurrency=excluded.concurrency,verified_free=excluded.verified_free,tpd=excluded.tpd`,
      )
      .run(
        policy.labId,
        policy.provider,
        policy.maxCalls,
        policy.maxTokens,
        policy.maxCostMicrousd,
        policy.requestsPerDay ?? policy.maxCalls,
        policy.requestsPerMinute,
        policy.tokensPerMinute,
        policy.concurrency,
        Number(policy.verifiedFree),
        policy.tokensPerDay ?? null,
      );
  }

  /** Only the current lease may durably authorize a provider POST. */
  beginDispatch(reservationId: string, model: string, now: number): boolean {
    return (
      this.db
        .prepare(
          `INSERT INTO model_dispatches(attempt_id,provider,reservation_id,started_at,requested_model)
        SELECT q.attempt_id,q.provider,q.id,?,? FROM quota_reservations q
        JOIN attempts a ON a.id=q.attempt_id JOIN jobs j ON j.id=a.job_id
        WHERE q.id=? AND q.state='reserved' AND j.state='leased'
          AND j.lease_token=a.lease_token AND j.lease_expires_at>?
        ON CONFLICT(attempt_id,provider) DO UPDATE SET
          reservation_id=excluded.reservation_id,started_at=excluded.started_at,
          requested_model=excluded.requested_model
        WHERE model_dispatches.reservation_id IS NULL`,
        )
        .run(now, model, reservationId, now).changes === 1
    );
  }

  /** A reservation without a send marker retains its call but consumes zero tokens. */
  settleUndispatched(reservationId: string): void {
    this.db
      .prepare(
        `UPDATE quota_reservations AS q SET state='settled',usage_tokens=0,usage_cost=0,
        outcome='failed_before_dispatch'
      WHERE q.id=? AND q.state='reserved' AND NOT EXISTS (
        SELECT 1 FROM model_dispatches d WHERE d.attempt_id=q.attempt_id
          AND d.provider=q.provider AND d.reservation_id IS NOT NULL)`,
      )
      .run(reservationId);
  }
  reserveAttempt(input: {
    labId: number;
    provider: string;
    attemptId: string;
    reservedTokens: number;
    reservedCostMicrousd?: number;
    now: number;
  }): Reservation {
    if (
      !input.attemptId ||
      !Number.isSafeInteger(input.now) ||
      !Number.isSafeInteger(input.reservedTokens) ||
      input.reservedTokens < 0
    )
      throw new Error("invalid_reservation");
    const cost = input.reservedCostMicrousd ?? 0;
    if (!Number.isSafeInteger(cost) || cost < 0)
      throw new Error("invalid_reservation");
    return this.transaction(() => {
      const old = this.db
        .prepare(
          "SELECT id,lab_id FROM quota_reservations WHERE provider=? AND attempt_id=?",
        )
        .get(input.provider, input.attemptId);
      if (old)
        return old.lab_id === input.labId
          ? {
              allowed: true,
              reservationId: String(old.id),
              dispatchAllowed: false,
            }
          : { allowed: false, reason: "reservation_conflict" };
      const p = this.db
        .prepare("SELECT * FROM quota_policies WHERE lab_id=? AND provider=?")
        .get(input.labId, input.provider);
      if (p?.verified_free !== 1 || cost !== 0)
        return { allowed: false, reason: "unapproved_budget" };
      // An expired owner cannot create the required pre-POST marker. Keep all
      // reservations that may have dispatched until usage is verified.
      this.db
        .prepare(
          `UPDATE quota_reservations AS q SET state='settled',usage_tokens=0,usage_cost=0,
          outcome='expired_before_dispatch'
        WHERE q.provider=? AND q.state='reserved'
          AND NOT EXISTS (SELECT 1 FROM model_dispatches d WHERE d.attempt_id=q.attempt_id
            AND d.provider=q.provider AND d.reservation_id IS NOT NULL)
          AND EXISTS (SELECT 1 FROM attempts a JOIN jobs j ON j.id=a.job_id
            WHERE a.id=q.attempt_id AND (j.state<>'leased' OR j.lease_token<>a.lease_token
              OR j.lease_expires_at<=?))`,
        )
        .run(input.provider, input.now);
      const lab = this.db
        .prepare(
          `SELECT COUNT(*) calls,COALESCE(SUM(COALESCE(usage_tokens,reserved_tokens)),0) tokens,COALESCE(SUM(COALESCE(usage_cost,reserved_cost)),0) cost FROM quota_reservations WHERE lab_id=?`,
        )
        .get(input.labId)!;
      const window = this.db
        .prepare(
          `SELECT COUNT(*) calls,COALESCE(SUM(COALESCE(usage_tokens,reserved_tokens)),0) tokens FROM quota_reservations WHERE provider=? AND created_at>?`,
        )
        .get(input.provider, input.now - 60000)!;
      // A recorded terminal Groq HTTP 400 ends execution, but does not prove
      // usage. The lab and provider windows still charge its full bound.
      const active = this.db
        .prepare(
          `SELECT COUNT(*) n FROM quota_reservations q
           LEFT JOIN model_dispatches d ON d.attempt_id=q.attempt_id
             AND d.provider=q.provider AND d.reservation_id=q.id
           WHERE q.provider=? AND q.state<>'settled'
           AND NOT COALESCE(
             q.provider='groq' AND q.state='uncertain' AND d.transport_outcome='rejected'
               AND json_extract(d.final_log,'$.httpStatus')=400,
             0
           )`,
        )
        .get(input.provider)!;
      const day = this.db
        .prepare(
          "SELECT COUNT(*) n, COALESCE(SUM(COALESCE(usage_tokens,reserved_tokens)),0) tokens FROM quota_reservations WHERE provider=? AND created_at>?",
        )
        .get(input.provider, input.now - 86400000)!;
      const labCap = this.db
        .prepare(
          "SELECT MIN(max_calls) calls,MIN(max_tokens) tokens,MIN(max_cost) cost FROM quota_policies WHERE lab_id=?",
        )
        .get(input.labId)!;
      const providerCap = this.db
        .prepare(
          "SELECT MIN(rpd) rpd,MIN(rpm) rpm,MIN(tpm) tpm,MIN(tpd) tpd,MIN(concurrency) concurrency FROM quota_policies WHERE provider=?",
        )
        .get(input.provider)!;
      if (
        Number(lab.calls) >= Number(labCap.calls) ||
        Number(lab.tokens) + input.reservedTokens > Number(labCap.tokens) ||
        Number(lab.cost) + cost > Number(labCap.cost)
      )
        return { allowed: false, reason: "lab_budget" };
      if (
        Number(day.n) >= Number(providerCap.rpd) ||
        (providerCap.tpd !== null &&
          Number(day.tokens) + input.reservedTokens >
            Number(providerCap.tpd)) ||
        Number(window.calls) >= Number(providerCap.rpm) ||
        Number(window.tokens) + input.reservedTokens >
          Number(providerCap.tpm) ||
        Number(active.n) >= Number(providerCap.concurrency)
      )
        return { allowed: false, reason: "provider_quota" };
      const id = randomUUID();
      this.db
        .prepare(
          "INSERT INTO quota_reservations(id,lab_id,provider,attempt_id,reserved_tokens,reserved_cost,created_at,state) VALUES (?,?,?,?,?,?,?,'reserved')",
        )
        .run(
          id,
          input.labId,
          input.provider,
          input.attemptId,
          input.reservedTokens,
          cost,
          input.now,
        );
      return { allowed: true, reservationId: id, dispatchAllowed: true };
    });
  }
  /** Trusted operator attests that the provider call ended and usage was verified. */
  reconcileVerifiedUsage(input: {
    reservationId: string;
    operator: string;
    reason: string;
    evidenceRef: string;
    now: number;
    tokens: number;
  }): "settled" | "replayed" {
    const { reservationId, operator, reason, evidenceRef, now, tokens } = input;
    if (
      ![reservationId, operator, evidenceRef].every((value) =>
        /^[\w./:-]{1,160}$/u.test(value),
      ) ||
      !reason.trim() ||
      reason.length > 500 ||
      !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(tokens) ||
      tokens < 0
    )
      throw new Error("invalid_reconciliation");
    return this.transaction(() => {
      const audit = this.db
        .prepare(
          "SELECT * FROM quota_reconciliation_audit WHERE reservation_id=?",
        )
        .get(reservationId);
      if (audit) {
        if (
          audit.operator !== operator ||
          audit.reason !== reason ||
          audit.evidence_ref !== evidenceRef ||
          audit.tokens !== tokens
        )
          throw new Error("reconciliation_conflict");
        return "replayed";
      }
      const pending = this.db
        .prepare(
          `SELECT q.id FROM quota_reservations q
        JOIN quota_policies p ON p.lab_id=q.lab_id AND p.provider=q.provider
        JOIN attempts a ON a.id=q.attempt_id JOIN jobs j ON j.id=a.job_id
        WHERE q.id=? AND q.state IN ('reserved','uncertain') AND q.reserved_cost=0
        AND p.verified_free=1 AND q.created_at<=?
        AND NOT (j.state='leased' AND j.lease_token=a.lease_token AND j.lease_expires_at>?)`,
        )
        .get(reservationId, now, now);
      if (!pending) throw new Error("reservation_not_reconcilable");
      this.db
        .prepare("INSERT INTO quota_reconciliation_audit VALUES (?,?,?,?,?,?)")
        .run(reservationId, operator, reason, evidenceRef, now, tokens);
      this.db
        .prepare(
          "UPDATE quota_reservations SET state='settled',usage_tokens=?,usage_cost=0,outcome='operator_verified' WHERE id=?",
        )
        .run(tokens, reservationId);
      return "settled";
    });
  }

  settleAttempt(input: {
    reservationId: string;
    usage?: { tokens: number; costMicrousd: number };
    outcome: "success" | "failure" | "uncertain";
    transportOutcome?: string;
  }): void {
    if (
      input.usage &&
      [input.usage.tokens, input.usage.costMicrousd].some(
        (n) => !Number.isSafeInteger(n) || n < 0,
      )
    )
      throw new Error("invalid_usage");
    this.transaction(() => {
      const old = this.db
        .prepare("SELECT state FROM quota_reservations WHERE id=?")
        .get(input.reservationId);
      if (!old) throw new Error("unknown_reservation");
      if (old.state === "settled") return;
      if (
        input.transportOutcome !== undefined &&
        this.db
          .prepare(
            "UPDATE model_dispatches SET transport_outcome=? WHERE reservation_id=?",
          )
          .run(input.transportOutcome, input.reservationId).changes !== 1
      )
        throw new Error("unknown_dispatch");
      if (!input.usage || input.outcome === "uncertain") {
        this.db
          .prepare(
            "UPDATE quota_reservations SET state='uncertain',outcome=? WHERE id=?",
          )
          .run(input.outcome, input.reservationId);
        return;
      }
      this.db
        .prepare(
          "UPDATE quota_reservations SET state='settled',usage_tokens=?,usage_cost=?,outcome=? WHERE id=?",
        )
        .run(
          input.usage.tokens,
          input.usage.costMicrousd,
          input.outcome,
          input.reservationId,
        );
    });
  }
}

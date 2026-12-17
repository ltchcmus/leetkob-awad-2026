import { setTimeout as delay } from "node:timers/promises";
import { WorkflowRepository } from "../db/workflow-repository.ts";
import { DurableLedger } from "../db/durable-ledger.ts";
import type { CallLog, ModelProvider } from "../ai/types.ts";
import { observeWorker } from "../observability.ts";

async function retryStorage<T>(write: () => T): Promise<T> {
  const start = performance.now();
  let retried = false;
  for (;;) {
    try {
      const result = write();
      if (retried)
        observeWorker("model.storage.recovered", performance.now() - start);
      return result;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("errcode" in error) ||
        (error.errcode !== 5 && error.errcode !== 6)
      )
        throw error;
      if (performance.now() - start >= 1500) {
        observeWorker("model.storage.exhausted", performance.now() - start);
        throw error;
      }
      retried = true;
      await delay(50);
    }
  }
}

/** Reserve durably before POST; a duplicate reservation never authorizes another POST. */
export function withDurableQuota(
  provider: ModelProvider,
  context: { databasePath: string; labId: number; attemptId: string },
): ModelProvider {
  return {
    ...provider,
    async generate(request, signal) {
      if (signal.aborted) return { kind: "failure", reason: "cancelled" };
      const repo = new WorkflowRepository(context.databasePath);
      const ledger = new DurableLedger(repo.db);
      try {
        const reservation = ledger.reserveAttempt({
          labId: context.labId,
          provider: provider.id,
          attemptId: context.attemptId,
          reservedTokens:
            Buffer.byteLength(request.prompt) + 64 + request.maxOutputTokens,
          now: Date.now(),
        });
        if (!reservation.allowed)
          return {
            kind: "failure",
            reason:
              reservation.reason === "provider_quota" ? "quota" : "budget",
          };
        if (!reservation.dispatchAllowed)
          return { kind: "failure", reason: "budget" };
        let dispatched = false;
        try {
          dispatched = await retryStorage(
            () =>
              !signal.aborted &&
              ledger.beginDispatch(
                reservation.reservationId,
                provider.model,
                Date.now(),
              ),
          );
          if (!dispatched) {
            await retryStorage(() =>
              ledger.settleUndispatched(reservation.reservationId),
            );
            return { kind: "failure", reason: "cancelled" };
          }
          if (signal.aborted) {
            await retryStorage(() =>
              ledger.settleAttempt({
                reservationId: reservation.reservationId,
                usage: { tokens: 0, costMicrousd: 0 },
                outcome: "failure",
                transportOutcome: "cancelled_before_post",
              }),
            );
            return { kind: "failure", reason: "cancelled" };
          }
          const started = performance.now();
          const result = await provider.generate(request, signal);
          const durationMs = Math.round(performance.now() - started);
          const usage = result.usage;
          const known =
            usage?.inputTokens !== undefined &&
            usage.outputTokens !== undefined;
          // Retrying the accounting transaction never repeats the provider POST.
          await retryStorage(() => {
            ledger.settleAttempt({
              reservationId: reservation.reservationId,
              transportOutcome:
                result.kind === "success" ? "success" : result.reason,
              ...(known && {
                usage: {
                  tokens:
                    usage.inputTokens! +
                    usage.outputTokens! +
                    (usage.reasoningTokens ?? 0),
                  costMicrousd: 0,
                },
              }),
              outcome: known
                ? result.kind === "success"
                  ? "success"
                  : "failure"
                : "uncertain",
            });
          });
          const requestId = result.providerRequestId;
          const secrets = [
            process.env.GEMINI_API_KEY,
            process.env.GROQ_API_KEY,
            process.env.NVIDIA_API_KEY,
          ].filter((value): value is string => Boolean(value));
          const safe = (value: string) =>
            value.length <= 200 &&
            /^[\w./:-]+$/.test(value) &&
            !secrets.some((secret) => value.includes(secret)) &&
            !/(?:AIza|gsk_|nvapi-|gh[pousr]_|sk-)/.test(value);
          const responseId = result.providerResponseId;
          const safeRequest = requestId && safe(requestId) ? requestId : null;
          const safeResponse =
            responseId && safe(responseId) ? responseId : null;
          if ((safeRequest || safeResponse) && safe(provider.model)) {
            repo.db
              .prepare(
                "INSERT OR IGNORE INTO attempt_model_calls VALUES (?,?,?,?,?,?,?,?,?,?)",
              )
              .run(
                provider.id + ":" + (safeRequest ?? safeResponse),
                context.attemptId,
                provider.id,
                safeRequest,
                safeResponse,
                provider.model,
                usage?.inputTokens ?? null,
                usage?.outputTokens ?? null,
                durationMs,
                result.kind,
              );
          }
          if (known && requestId && safe(requestId) && safe(provider.model)) {
            repo.db
              .prepare(
                `INSERT OR IGNORE INTO model_call_metadata(provider_request_id,submission_id,attempt_id,model,input_tokens,output_tokens,duration_ms,cost_microusd)
              SELECT ?,j.submission_id,a.id,?,?,?,?,0 FROM attempts a JOIN jobs j ON j.id=a.job_id WHERE a.id=?`,
              )
              .run(
                requestId,
                provider.model,
                usage.inputTokens!,
                usage.outputTokens!,
                durationMs,
                context.attemptId,
              );
          }
          return result;
        } catch {
          await retryStorage(() => {
            if (!dispatched)
              return ledger.settleUndispatched(reservation.reservationId);
            ledger.settleAttempt({
              reservationId: reservation.reservationId,
              outcome: "uncertain",
            });
          });
          return { kind: "failure", reason: "connection" };
        }
      } finally {
        repo.close();
      }
    },
  };
}

/** Record the router's final validated outcome, including decisions before dispatch. */
export function persistModelOutcome(
  databasePath: string,
  attemptId: string,
  entry: CallLog,
): void {
  const repo = new WorkflowRepository(databasePath);
  try {
    // The router can finish before the aborted transport returns. Keep usage
    // charged as uncertain until the transport or an operator can verify it.
    if (entry.outcome === "timeout" || entry.outcome === "cancelled") {
      repo.db
        .prepare(
          `UPDATE quota_reservations SET state='uncertain', outcome='uncertain'
          WHERE state='reserved' AND id=(
            SELECT reservation_id FROM model_dispatches WHERE attempt_id=? AND provider=?
          )`,
        )
        .run(attemptId, entry.provider);
    }
    const dispatch = repo.db
      .prepare(
        `SELECT d.reservation_id, d.transport_outcome, q.state
      FROM model_dispatches d LEFT JOIN quota_reservations q ON q.id=d.reservation_id
      WHERE d.attempt_id=? AND d.provider=?`,
      )
      .get(attemptId, entry.provider);
    const audit = {
      ...entry,
      dispatched:
        Boolean(dispatch?.reservation_id) &&
        dispatch?.transport_outcome !== "cancelled_before_post",
      reservationId: dispatch?.reservation_id ?? null,
      settlement: dispatch?.state ?? null,
    };
    repo.db
      .prepare(
        `INSERT INTO model_dispatches(attempt_id,provider,started_at,requested_model,final_log)
      VALUES (?,?,?,?,?) ON CONFLICT(attempt_id,provider) DO UPDATE SET final_log=excluded.final_log`,
      )
      .run(
        attemptId,
        entry.provider,
        Date.now(),
        entry.model,
        JSON.stringify(audit),
      );
  } finally {
    repo.close();
  }
}

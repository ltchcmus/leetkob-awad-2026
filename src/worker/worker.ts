import type { WorkflowRepository } from "../db/workflow-repository.ts";
import { createHash } from "node:crypto";
import { modelWaitMinDelayMs, WorkflowError } from "../queue/types.ts";
import { Problem } from "../problem.ts";
import { observeWorker, workerTrace } from "../observability.ts";
import { retryStorage } from "./retry-storage.ts";
import type {
  Claim,
  ConstraintEvaluation,
  JudgeResult,
} from "../queue/types.ts";
import type {
  CheckerOutput,
  PipelineAdapters,
  WorkerOptions,
} from "./types.ts";

class WorkerFailure extends Error {
  readonly quarantined: boolean;
  constructor(code: string, quarantined = false) {
    super(code);
    this.quarantined = quarantined;
  }
}

function bounded<T>(
  action: (signal: AbortSignal) => Promise<T>,
  controller: AbortController,
  timeoutMs: number,
  code: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const finish = (result: { value: T } | { error: unknown }) => {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort", abort);
      if ("error" in result) reject(result.error);
      else resolve(result.value);
    };
    const abort = () => finish({ error: controller.signal.reason });
    const timer = setTimeout(
      () => controller.abort(new WorkerFailure(code)),
      timeoutMs,
    );
    if (controller.signal.aborted) {
      abort();
      return;
    }
    controller.signal.addEventListener("abort", abort, { once: true });
    Promise.resolve()
      .then(() => action(controller.signal))
      .then(
        (value) => finish({ value }),
        (error) => finish({ error }),
      );
  });
}

type JobContext = {
  repo: WorkflowRepository;
  adapters: PipelineAdapters;
  claim: Claim;
  controller: AbortController;
  now: () => number;
  timeoutMs: number;
};

function startHeartbeat(context: JobContext, leaseMs: number): () => void {
  const { repo, claim, now, controller } = context;
  const heartbeat = setInterval(
    () => {
      try {
        if (!repo.renewLease(claim, now(), leaseMs))
          controller.abort(new WorkerFailure("lease_lost"));
      } catch {
        controller.abort(new WorkerFailure("lease_lost"));
      }
    },
    Math.max(25, Math.floor(leaseMs / 3)),
  );
  heartbeat.unref();
  return () => clearInterval(heartbeat);
}

async function ensureJudgeResult(context: JobContext): Promise<JudgeResult> {
  const { repo, claim, now, adapters, controller, timeoutMs } = context;
  if (claim.judgeResult !== null) return claim.judgeResult;
  if (adapters.awaitsSandboxCleanup) {
    await retryStorage(() => repo.startSandboxAttempt(claim, now()), "sandbox");
    const metadata = {
      policyVersion: adapters.policyVersion ?? "unspecified",
      sourceHash: createHash("sha256").update(claim.source).digest("hex"),
      snapshotVersion: claim.snapshotVersion ?? 1,
    };
    await retryStorage(
      () => repo.recordAttemptMetadata(claim, metadata, now()),
      "sandbox",
    );
  }
  const action = (signal: AbortSignal) => adapters.runInSandbox(claim, signal);
  const timer = adapters.awaitsSandboxCleanup
    ? setTimeout(
        () => controller.abort(new WorkerFailure("sandbox_timeout")),
        timeoutMs,
      )
    : undefined;
  const sandboxStarted = performance.now();
  const result = await (
    adapters.awaitsSandboxCleanup
      ? action(controller.signal)
      : bounded(action, controller, timeoutMs, "sandbox_timeout")
  ).finally(() => {
    clearTimeout(timer);
    observeWorker("sandbox", performance.now() - sandboxStarted);
  });
  if (result.kind === "infrastructure_error") {
    if (adapters.awaitsSandboxCleanup) {
      // A timed-out/disconnected mutation can finish after the cleanup list read.
      const cleanupConfirmed =
        result.cleanupSucceeded === true &&
        ![
          "daemon_unavailable",
          "controller_error",
          "controller_timeout",
        ].includes(result.code);
      repo.recordAttemptCleanup(
        claim,
        cleanupConfirmed,
        result.retryable === true,
        result.code.replace(/[^a-z0-9_]/g, "_").slice(0, 80) || "unknown",
        now(),
      );
      const code = /^[a-z0-9_]{1,80}$/u.test(result.code)
        ? result.code
        : "sandbox_protocol_error";
      throw new WorkerFailure(
        code,
        result.retryable !== true || !cleanupConfirmed,
      );
    }
    const known = new Set([
      "sandbox_unavailable",
      "image_unavailable",
      "transport_unavailable",
      "sandbox_timeout",
      "sandbox_protocol_error",
    ]);
    throw new WorkerFailure(
      known.has(result.code) ? result.code : "sandbox_unavailable",
    );
  }
  if (result.kind !== "judged")
    throw new WorkerFailure("sandbox_protocol_error");
  if (adapters.awaitsSandboxCleanup)
    repo.recordAttemptCleanup(claim, true, true, "completed", now());
  const storeStarted = performance.now();
  repo.recordJudgeResult(claim, result, now());
  observeWorker("judge.stored", performance.now() - storeStarted);
  return result;
}

function persistCheckerResult(
  context: JobContext,
  result: CheckerOutput,
): void {
  const { repo, claim, now } = context;
  try {
    if (result?.solution !== claim.submissionId)
      throw new WorkflowError("invalid-checker-result");
    repo.completeChecking(claim, result.evaluations, now());
  } catch (error) {
    if (
      !(error instanceof WorkflowError) ||
      error.code !== "invalid-checker-result"
    )
      throw error;
    const unsure: ConstraintEvaluation[] = claim.constraints.map((c) => ({
      constraintId: c.id,
      verdict: "unsure",
      source: "guardrail",
      evidence: [],
      reason: "invalid_checker_result",
    }));
    repo.completeChecking(claim, unsure, now());
  }
}

async function checkAccepted(context: JobContext): Promise<boolean> {
  const { claim, adapters, controller, timeoutMs } = context;
  if (claim.modelWaitStartedAt !== undefined)
    observeWorker(
      "model.quota.resume",
      context.now() - claim.modelWaitStartedAt,
    );
  const input = {
    ...(adapters.awaitsSandboxCleanup && {
      identities: context.repo.getRedactionContext(claim),
    }),
    ...(adapters.awaitsSandboxCleanup && {
      labId: claim.labId,
      attemptId: claim.attemptId,
    }),
    ...(claim.modelWaitDeadline !== undefined &&
      context.now() >= claim.modelWaitDeadline && {
        modelQuotaExpired: true as const,
      }),
    solution: claim.submissionId,
    statement: claim.statement,
    source: claim.source,
    constraints: claim.constraints,
  };
  const result = await bounded(
    (signal) => adapters.checkSubmission(input, signal),
    controller,
    timeoutMs,
    "checker_timeout",
  );
  const delay = result.modelRetryAfterMs;
  if (
    result.solution === claim.submissionId &&
    delay !== undefined &&
    Number.isSafeInteger(delay) &&
    delay > 0 &&
    !controller.signal.aborted
  ) {
    const jitter = Number.parseInt(claim.submissionId.slice(0, 6), 16) % 251;
    const waitingMs = Math.max(modelWaitMinDelayMs, delay) + jitter;
    if (
      await retryStorage(() => {
        const now = context.now();
        return context.repo.deferModelReview(
          claim,
          now,
          now + waitingMs,
          result.groqQuotaAccount,
        );
      }, "model")
    ) {
      observeWorker("model.quota.wait", waitingMs);
      return false;
    }
    result.modelQuotaReason = "quota_wait_exhausted";
  }
  const terminalReason = result.modelQuotaReason;
  if (terminalReason) {
    result.evaluations = result.evaluations.map((row) =>
      row.verdict === "unsure" &&
      row.source === "guardrail" &&
      (row.reason === "quota" ||
        row.reason === "rate_limit" ||
        row.reason === "budget")
        ? { ...row, reason: terminalReason }
        : row,
    );
  }
  const storeStarted = performance.now();
  persistCheckerResult(context, result);
  observeWorker("verdict.stored", performance.now() - storeStarted);
  return true;
}

function leaseLost(error: unknown): boolean {
  return (
    (error instanceof WorkflowError && error.code === "lease-lost") ||
    (error instanceof WorkerFailure && error.message === "lease_lost")
  );
}

function retryFailure(
  context: JobContext,
  error: unknown,
  phase: "sandbox" | "checker",
  options: WorkerOptions,
): "retry" | "lease_lost" {
  if (leaseLost(error)) return "lease_lost";
  const code =
    error instanceof WorkerFailure ? error.message : `${phase}_unavailable`;
  try {
    context.repo.retryJob(
      context.claim,
      code,
      context.now(),
      options.retryDelayMs ?? 1000,
    );
  } catch (retryError) {
    if (leaseLost(retryError)) return "lease_lost";
    throw retryError;
  }
  options.onEvent?.({ event: "job.retry", jobId: context.claim.jobId, code });
  return "retry";
}

export async function processOneJob(
  repo: WorkflowRepository,
  adapters: PipelineAdapters,
  options: WorkerOptions,
): Promise<"idle" | "completed" | "retry" | "lease_lost" | "quarantined"> {
  const now = options.now ?? Date.now;
  const leaseMs = options.leaseMs ?? 30_000;
  const timeoutMs = options.adapterTimeoutMs ?? 300_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 3_600_000)
    throw new Error("Invalid adapter timeout");
  if (options.signal?.aborted) return "idle";
  let claim: Claim | null;
  try {
    claim = repo.claimJob(options.workerId, {
      now: now(),
      leaseMs,
      preferModel: options.preferModel ?? false,
      ...(options.groqQuotaAccount && {
        groqQuotaAccount: options.groqQuotaAccount,
      }),
    });
  } catch (error) {
    if (!(error instanceof Problem) || error.kind !== "publication-unavailable")
      throw error;
    options.onEvent?.({ event: "worker.queue_claim_busy" });
    return "retry";
  }
  if (!claim) return "idle";
  const operations = options.operations;
  const processClaim = async (): Promise<
    "completed" | "retry" | "lease_lost" | "quarantined"
  > => {
    observeWorker("queue.claim", 0);
    options.onEvent?.({ event: "job.claimed", jobId: claim.jobId });
    const controller = new AbortController();
    const cancel = () =>
      controller.abort(new WorkerFailure("worker_cancelled"));
    options.signal?.addEventListener("abort", cancel, { once: true });
    const context: JobContext = {
      repo,
      adapters,
      claim,
      controller,
      now,
      timeoutMs,
    };
    const stopHeartbeat = startHeartbeat(context, leaseMs);
    let phase: "sandbox" | "checker" = "sandbox";
    try {
      if (
        adapters.awaitsSandboxCleanup &&
        !(await retryStorage(
          () => repo.renewLease(claim, now(), leaseMs),
          "sandbox",
        ))
      ) {
        return "lease_lost";
      }
      const judge = await ensureJudgeResult(context);
      if (judge.judgeStatus === "AC") {
        phase = "checker";
        if (!(await checkAccepted(context))) return "retry";
      }
      options.onEvent?.({ event: "job.completed", jobId: claim.jobId });
      observeWorker("job.completed", 0);
      return "completed";
    } catch (error) {
      if (
        phase === "sandbox" &&
        adapters.awaitsSandboxCleanup &&
        !leaseLost(error) &&
        (!(error instanceof WorkerFailure) || error.quarantined)
      ) {
        try {
          repo.recordAttemptCleanup(
            claim,
            false,
            false,
            "sandbox_cleanup_unconfirmed",
            now(),
          );
        } catch {
          /* Expired leases are reconciled by UUID during recovery. */
        }
        options.onEvent?.({
          event: "job.quarantined",
          jobId: claim.jobId,
          code:
            error instanceof WorkerFailure
              ? error.message
              : "sandbox_cleanup_unconfirmed",
        });
        observeWorker("job.quarantined", 0);
        return "quarantined";
      }
      observeWorker("job.retry", 0);
      return retryFailure(context, error, phase, options);
    } finally {
      stopHeartbeat();
      options.signal?.removeEventListener("abort", cancel);
    }
  };
  return operations
    ? workerTrace.run(
        {
          record: (event) => operations.record(event),
          submissionId: claim.submissionId,
          attemptId: claim.attemptId,
        },
        processClaim,
      )
    : processClaim();
}

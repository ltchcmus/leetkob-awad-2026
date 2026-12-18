import { randomUUID } from "node:crypto";
import { LabBudget } from "./budget.ts";
import { callLog } from "./call-log.ts";
import { canFallback, CircuitBreaker } from "./circuit-breaker.ts";
import { makePrompt } from "./prompt.ts";
import { guardOwnershipEvidence } from "./ownership-evidence.ts";
import { RateLimiter } from "./rate-limiter.ts";
import { validateModel } from "./schema.ts";
import type {
  CallLog,
  ConstraintResult,
  FailureReason,
  ModelProvider,
  ModelRequest,
  ProviderResult,
  RouterOptions,
  SemanticInput,
} from "./types.ts";

export function unsure(
  constraintId: string,
  reason: FailureReason,
): ConstraintResult {
  return {
    constraintId,
    verdict: "unsure",
    evidence: [],
    source: "guardrail",
    reason,
  };
}
type Slot = {
  provider: ModelProvider;
  limiter: RateLimiter;
  breaker: CircuitBreaker;
};
export type SharedAdmission = {
  limiter: RateLimiter;
  estimate: (request: ModelRequest) => number;
};

async function boundedCall(
  provider: ModelProvider,
  request: ModelRequest,
  signal: AbortSignal,
  abortReason: () => FailureReason,
  release: (measuredTokens?: number, undispatched?: boolean) => void,
  limiterWithFeedback?: RateLimiter,
): Promise<ProviderResult> {
  let stop: () => void = () => {};
  const aborted = new Promise<ProviderResult>((resolve) => {
    stop = () => resolve({ kind: "failure", reason: abortReason() });
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    if (signal.aborted) {
      release(undefined, true);
      return { kind: "failure", reason: abortReason() };
    }
    // Keep the concurrency reservation until an abort-ignoring transport actually settles.
    const pending = (async () => provider.generate(request, signal))()
      .catch((): ProviderResult => ({ kind: "failure", reason: "rejected" }))
      .then((result) => {
        const { inputTokens, outputTokens, reasoningTokens } =
          result.usage ?? {};
        release(
          provider.id === "groq" &&
            inputTokens !== undefined &&
            outputTokens !== undefined
            ? inputTokens +
                outputTokens +
                (reasoningTokens ?? 0) -
                (limiterWithFeedback
                  ? (result.usage?.cachedInputTokens ?? 0)
                  : 0)
            : undefined,
          result.kind === "failure" &&
            (result.reason === "quota" || result.reason === "budget"),
        );
        if (result.providerQuota)
          limiterWithFeedback?.observeProvider(
            result.providerQuota,
            performance.now(),
          );
        return result;
      });
    const result = await Promise.race([aborted, pending]);
    return signal.aborted ? { kind: "failure", reason: abortReason() } : result;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export class ModelRouter {
  private readonly budget: LabBudget;
  private readonly options: RouterOptions;
  private readonly slots: Slot[];
  private readonly write: (entry: CallLog) => unknown;
  private readonly admission: SharedAdmission | undefined;

  constructor(
    providers: readonly ModelProvider[],
    options: RouterOptions,
    write: (entry: CallLog) => unknown = () => {},
    admission?: SharedAdmission,
  ) {
    if (admission && (providers.length !== 1 || providers[0]?.id !== "groq"))
      throw new Error("Shared evaluation admission requires one Groq provider");
    this.admission = admission;
    this.options = {
      ...options,
      sensitiveValues: [...(options.sensitiveValues ?? [])],
      verifiedFreeProviders: [...(options.verifiedFreeProviders ?? [])],
    };
    this.write = write;
    this.budget = new LabBudget(options.maxLabCalls, options.maxLabTokens);
    this.slots = providers.slice(0, 3).map((provider) => ({
      provider,
      limiter: admission?.limiter ?? new RateLimiter(provider.quota),
      breaker: new CircuitBreaker(),
    }));
  }

  get ready(): boolean {
    return !this.options.off && this.slots.length > 0;
  }

  async evaluate(
    input: SemanticInput,
    external?: AbortSignal,
  ): Promise<ConstraintResult[]> {
    const ids = input.constraints.map((c) => c.id);
    const reject = (reason: FailureReason) =>
      ids.map((id) => unsure(id, reason));
    if (!ids.length) return [];
    if (this.options.off) return reject("model_off");
    if (external?.aborted) return reject("cancelled");
    if (!this.slots.length) return reject("unconfigured");
    const secrets = this.options.sensitiveValues ?? [];
    const prepared = makePrompt(input, secrets);
    if (!prepared) return reject("unsafe_input");
    const ctrl = new AbortController();
    const cancel = () => ctrl.abort();
    external?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, this.options.timeoutMs);
    try {
      return await this.route(input, prepared, ctrl.signal, () =>
        external?.aborted ? "cancelled" : "timeout",
      );
    } finally {
      clearTimeout(timer);
      external?.removeEventListener("abort", cancel);
    }
  }

  private async route(
    input: SemanticInput,
    prepared: NonNullable<ReturnType<typeof makePrompt>>,
    signal: AbortSignal,
    abortReason: () => FailureReason,
  ): Promise<ConstraintResult[]> {
    const { labId } = input;
    const reject = (reason: FailureReason) =>
      prepared.ids.map((id) => unsure(id, reason));
    const tokens =
      Buffer.byteLength(prepared.prompt) + 64 + this.options.maxOutputTokens;
    const request = {
      prompt: prepared.prompt,
      maxOutputTokens: this.options.maxOutputTokens,
    };
    const quotaTokens = this.admission?.estimate(request) ?? tokens;
    const correlationId = randomUUID();
    const record = async (
      provider: ModelProvider,
      result: ProviderResult,
      attempt: number,
      start: number,
      dispatched: boolean,
      quotaRetryAfterMs?: number,
    ) => {
      try {
        await this.write({
          ...callLog(
            correlationId,
            attempt,
            provider,
            result,
            performance.now() - start,
            this.options.verifiedFreeProviders?.includes(provider.id) ?? false,
            this.options.sensitiveValues ?? [],
          ),
          timestamp: new Date().toISOString(),
          dispatched,
          ...(quotaRetryAfterMs !== undefined && { quotaRetryAfterMs }),
        });
      } catch {
        // An audit sink failure never triggers another dispatch.
      }
    };
    let outcome: FailureReason = "unavailable";
    let attempt = 0;
    for (const { provider, limiter, breaker } of this.slots) {
      if (attempt >= this.options.maxAttempts) break;
      if (signal.aborted) return reject(abortReason());
      if (!this.budget.allows(labId, tokens)) {
        await record(
          provider,
          { kind: "failure", reason: "budget" },
          attempt + 1,
          performance.now(),
          false,
        );
        return reject("budget");
      }
      // In-process cooldowns and rolling windows measure elapsed time.
      const now = performance.now();
      if (!breaker.acquire(now)) {
        outcome = "circuit_open";
        await record(
          provider,
          { kind: "failure", reason: outcome },
          attempt + 1,
          performance.now(),
          false,
        );
        continue;
      }
      const release = limiter.reserve(quotaTokens, now);
      if (!release) {
        breaker.defer();
        outcome = "quota";
        await record(
          provider,
          { kind: "failure", reason: outcome },
          attempt + 1,
          performance.now(),
          false,
          limiter.minuteRetryDelay(quotaTokens, now),
        );
        continue;
      }
      this.budget.charge(labId, tokens);
      const start = performance.now();
      attempt++;
      const result = await boundedCall(
        provider,
        request,
        signal,
        abortReason,
        release,
        this.admission?.limiter,
      );
      const deniedBeforeDispatch =
        result.kind === "failure" &&
        (result.reason === "quota" || result.reason === "budget");
      if (deniedBeforeDispatch) {
        attempt--;
        this.budget.release(labId, tokens);
        breaker.defer();
      } else {
        breaker.settle(result, performance.now());
      }
      const validation =
        result.kind === "success"
          ? validateModel(
              result.text,
              prepared.ids,
              prepared.original,
              prepared.visible,
            )
          : result;
      const evidenceChecked =
        "results" in validation
          ? guardOwnershipEvidence(input, validation.results)
          : undefined;
      const failure =
        "reason" in validation
          ? validation.reason
          : evidenceChecked?.some((row) => row.reason === "invalid_evidence")
            ? "invalid_evidence"
            : undefined;
      const logged = failure
        ? { ...result, kind: "failure" as const, reason: failure }
        : result;
      await record(
        provider,
        logged,
        deniedBeforeDispatch ? attempt + 1 : attempt,
        start,
        !deniedBeforeDispatch,
      );
      if (evidenceChecked) return evidenceChecked;
      if (!("reason" in validation)) return reject("invalid_schema");
      outcome = validation.reason;
      if (outcome !== "quota" && !canFallback(outcome)) break;
      // The failing provider is never retried in this evaluation. Its breaker honors Retry-After.
    }
    return reject(outcome);
  }
}

export type EvidenceLine = { line: number; text: string };
export type Verdict = "pass" | "violation" | "unsure";
export type SemanticInput = {
  labId: string;
  statement: string;
  source: string;
  identities?: readonly string[];
  constraints: readonly { id: string; text: string }[];
};
export type FailureReason =
  | "model_off"
  | "unconfigured"
  | "budget"
  | "quota"
  | "circuit_open"
  | "unsafe_input"
  | "invalid_schema"
  | "invalid_evidence"
  | "timeout"
  | "cancelled"
  | "rate_limit"
  | "unavailable"
  | "connection"
  | "refusal"
  | "rejected";
export type QuotaLimit =
  | "minute_requests"
  | "minute_tokens"
  | "minute_requests_and_tokens"
  | "daily_requests"
  | "daily_tokens"
  | "request_too_large"
  | "active_reservation"
  | "provider_cooldown"
  | "lab_budget"
  | "provider_retry_budget"
  | "prior_dispatch";
export type ConstraintResult = {
  constraintId: string;
  verdict: Verdict;
  evidence: EvidenceLine[];
  source: "model" | "guardrail" | "hard-rule";
  reason?: FailureReason;
};
export type Usage = {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
};
export type ProviderQuotaSnapshot = {
  requests?: { remaining: number; resetMs: number };
  tokens?: { remaining: number; resetMs: number };
};
export type ProviderErrorCode =
  | "invalid_request_error"
  | "json_validate_failed"
  | "context_length_exceeded"
  | "model_not_found"
  | "model_decommissioned"
  | "unsupported_parameter";
export type ProviderResult = {
  httpStatus?: number;
  modelActual?: string;
  providerRequestId?: string;
  providerResponseId?: string;
  providerErrorCode?: ProviderErrorCode;
  usage?: Usage;
  providerQuota?: ProviderQuotaSnapshot;
  retryAfterMs?: number;
  quotaLimit?: QuotaLimit;
} & (
  { kind: "success"; text: string } | { kind: "failure"; reason: FailureReason }
);
export type Quota = {
  requestsPerMinute: number;
  tokensPerMinute: number;
  concurrency: number;
  requestsPerDay?: number;
  tokensPerDay?: number;
};
export type ModelRequest = { prompt: string; maxOutputTokens: number };
export interface ModelProvider {
  id: string;
  model: string;
  quota: Quota;
  generate(request: ModelRequest, signal: AbortSignal): Promise<ProviderResult>;
}
export type CallLog = {
  timestamp?: string;
  dispatched?: boolean;
  quotaRetryAfterMs?: number;
  quotaLimit?: QuotaLimit;
  providerRetryAfterMs?: number;
  correlationId: string;
  attempt: number;
  provider: string;
  model: string;
  modelActual?: string;
  httpStatus?: number;
  providerRequestId?: string;
  providerResponseId?: string;
  providerErrorCode?: ProviderErrorCode;
  usage?: Usage;
  providerQuota?: ProviderQuotaSnapshot;
  latencyMs: number;
  outcome: "success" | FailureReason;
} & (
  | { pricing: "verified_free"; cost: { amount: 0; currency: "USD" } }
  | { pricing: "synthetic" | "unverified" }
);
export type RouterOptions = {
  off: boolean;
  timeoutMs: number;
  maxAttempts: number;
  maxOutputTokens: number;
  maxLabCalls: number;
  maxLabTokens: number;
  sensitiveValues?: readonly string[];
  verifiedFreeProviders?: readonly string[];
};

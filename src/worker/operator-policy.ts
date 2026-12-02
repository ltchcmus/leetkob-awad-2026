import type { WorkflowRepository } from "../db/workflow-repository.ts";
import { DurableLedger } from "../db/durable-ledger.ts";
import type { QuotaPolicy } from "../db/durable-ledger.ts";
type OperatorPolicy = Omit<QuotaPolicy, "labId">;
export function validateOperatorPolicies(value: unknown): OperatorPolicy[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3)
    throw new Error("invalid_operator_policy");
  const seen = new Set<string>();
  for (const p of value) {
    if (
      !p ||
      !["groq", "gemini", "nvidia"].includes(p.provider) ||
      seen.has(p.provider) ||
      p.verifiedFree !== true ||
      p.maxCostMicrousd !== 0 ||
      [
        "maxCalls",
        "maxTokens",
        "requestsPerMinute",
        "requestsPerDay",
        "tokensPerMinute",
        "tokensPerDay",
        "concurrency",
      ].some((k) => !Number.isSafeInteger(p[k]) || p[k] < 1)
    )
      throw new Error(
        "Explicit approved free-only quotas including TPD are required",
      );
    seen.add(p.provider);
  }
  return value as OperatorPolicy[];
}
export function ensureOperatorPolicies(
  repo: WorkflowRepository,
  labId: number,
  policies: readonly OperatorPolicy[],
) {
  repo.db.exec("BEGIN IMMEDIATE");
  try {
    for (const policy of policies) {
      const existing = repo.db
        .prepare("SELECT 1 FROM quota_policies WHERE lab_id=? AND provider=?")
        .get(labId, policy.provider);
      if (!existing) new DurableLedger(repo.db).configure({ ...policy, labId });
      // A tighter approved cap can apply to old rows without touching reservations.
      repo.db
        .prepare(
          "UPDATE quota_policies SET tpd=CASE WHEN tpd IS NULL OR tpd>? THEN ? ELSE tpd END WHERE provider=?",
        )
        .run(policy.tokensPerDay!, policy.tokensPerDay!, policy.provider);
    }
    repo.db.exec("COMMIT");
  } catch (error) {
    if (repo.db.isTransaction) repo.db.exec("ROLLBACK");
    throw error;
  }
}

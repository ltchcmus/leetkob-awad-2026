import { readFileSync } from "node:fs";
import { adapters as base } from "../src/worker/execution-adapters.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import { DurableLedger } from "../src/db/durable-ledger.ts";

// This operator-owned policy is separate from all student/TA request bodies.
const policies = JSON.parse(
  readFileSync("/etc/leetkob/model-policy.json", "utf8"),
);
export const adapters = {
  ...base,
  async checkSubmission(...args: Parameters<typeof base.checkSubmission>) {
    const [input] = args;
    const repo = new WorkflowRepository(process.env.DATABASE_PATH!);
    try {
      for (const policy of policies) {
        if (
          !repo.db
            .prepare(
              "SELECT 1 FROM quota_policies WHERE lab_id=? AND provider=?",
            )
            .get(input.labId!, policy.provider)
        ) {
          new DurableLedger(repo.db).configure({
            ...policy,
            labId: input.labId,
          });
        }
      }
    } finally {
      repo.close();
    }
    return base.checkSubmission(...args);
  },
};

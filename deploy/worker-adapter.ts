import { readFileSync } from "node:fs";
import { adapters as base } from "../src/worker/execution-adapters.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";
import {
  validateOperatorPolicies,
  ensureOperatorPolicies,
} from "../src/worker/operator-policy.ts";

// This operator-owned policy is separate from all student/TA request bodies.
const policies = validateOperatorPolicies(
  JSON.parse(readFileSync("/etc/leetkob/model-policy.json", "utf8")),
);
export const adapters = {
  ...base,
  async checkSubmission(...args: Parameters<typeof base.checkSubmission>) {
    const [input] = args;
    const repo = new WorkflowRepository(process.env.DATABASE_PATH!);
    try {
      ensureOperatorPolicies(repo, input.labId!, policies);
    } finally {
      repo.close();
    }
    return base.checkSubmission(...args);
  },
};

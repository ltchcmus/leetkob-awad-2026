import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModelRouter } from "../src/ai/config.ts";
const valid: Record<string, string> = {
  MODEL_OFF: "0",
  LLM_ALLOW_PAID: "false",
  LLM_LAB_BUDGET_USD: "0",
  LLM_PRIMARY: "groq",
  LLM_LAB_MAX_CALLS: "150",
  LLM_LAB_MAX_TOKENS: "180000",
  LLM_TIMEOUT_MS: "30000",
  LLM_MAX_ATTEMPTS: "1",
  LLM_MAX_OUTPUT_TOKENS: "1024",
  GROQ_API_KEY: "synthetic-config-key",
  GROQ_MODEL: "openai/gpt-oss-120b",
  GROQ_FREE_VERIFIED_MODEL: "openai/gpt-oss-120b",
  GROQ_RPM: "20",
  GROQ_RPD: "200",
  GROQ_TPM: "8000",
  GROQ_TPD: "200000",
  GROQ_CONCURRENCY: "1",
};
const limits = [
  ["LLM_TIMEOUT_MS", 30000],
  ["LLM_MAX_ATTEMPTS", 3],
  ["LLM_MAX_OUTPUT_TOKENS", 8192],
  ["LLM_LAB_MAX_CALLS", 100000],
  ["LLM_LAB_MAX_TOKENS", 1000000000],
  ["GROQ_RPM", 10000],
  ["GROQ_RPD", 100000],
  ["GROQ_TPM", 100000000],
  ["GROQ_TPD", 1000000000],
  ["GROQ_CONCURRENCY", 32],
] as const;
const failures = [
  ["zero", "0"],
  ["negative", "-1"],
  ["fraction", "1.5"],
  ["non-finite", "Infinity"],
] as const;
for (const [key, max] of limits) {
  for (const [boundary, value] of [
    ...failures,
    ["above maximum", String(max + 1)],
  ]) {
    test("configuration guard: " + key + " " + boundary, () => {
      let dispatched = 0;
      const router = loadModelRouter(
        { ...valid, [key]: value },
        {
          fetch: async () => {
            dispatched++;
            throw new Error("A configuration-only test must not dispatch");
          },
        },
      );
      assert.equal(router.ready, false);
      assert.equal(dispatched, 0);
    });
  }
}
test("the approved free-only configuration permits router admission", () => {
  assert.equal(loadModelRouter(valid).ready, true);
});

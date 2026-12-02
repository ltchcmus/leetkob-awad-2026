import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("the evaluation driver refuses arbitrary write destinations before any inference", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/pa4-eval-ci.ts", "untrusted-output-sentinel"],
    {
      env: { ...process.env, MODEL_OFF: "1" },
      encoding: "utf8",
      timeout: 5000,
    },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fixed evaluation evidence destination/);
  assert.doesNotMatch(result.stderr, /untrusted-output-sentinel/);
});

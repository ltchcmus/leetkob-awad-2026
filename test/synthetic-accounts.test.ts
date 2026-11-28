import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { seedSyntheticAccounts } from "../scripts/synthetic-accounts.ts";
import { WorkflowRepository } from "../src/db/workflow-repository.ts";

test("five-actor bootstrap is repeatable and seeds no lab", () => {
  const dir = mkdtempSync(join(tmpdir(), "leetkob-synthetic-"));
  const repo = new WorkflowRepository(join(dir, "app.db"));
  try {
    const first = seedSyntheticAccounts(repo);
    const second = seedSyntheticAccounts(repo);
    assert.equal(first.classId, second.classId);
    assert.equal(first.foreignClassId, second.foreignClassId);
    assert.notEqual(first.classId, first.foreignClassId);
    for (const [table, count] of [
      ["users", 5],
      ["classes", 2],
      ["ta_classes", 2],
      ["enrollments", 2],
      ["labs", 0],
    ] as const)
      assert.equal(
        repo.db.prepare(`SELECT COUNT(*) n FROM ${table}`).get()?.n,
        count,
      );
  } finally {
    repo.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runCli, readDataset } from "../src/checker/cli.ts";

test("an already cancelled offline CLI still writes every unique prediction pair", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "checker-interrupt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const before = process.env.MODEL_OFF;
  process.env.MODEL_OFF = "1";
  t.after(() => {
    if (before === undefined) delete process.env.MODEL_OFF;
    else process.env.MODEL_OFF = before;
  });
  const output = join(dir, "predictions.jsonl");
  const data = "test/eval-cases/own";
  await runCli(["--data", data, "--predictions", output], AbortSignal.abort());
  const rows = readFileSync(output, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const count = readDataset(data).reduce(
    (n, item) => n + item.constraints.length,
    0,
  );
  assert.equal(rows.length, count);
  assert.equal(
    new Set(rows.map((r) => r.solution + ":" + r.constraint)).size,
    count,
  );
  assert.ok(
    rows.every((r) => ["pass", "violation", "unsure"].includes(r.verdict)),
  );
});
